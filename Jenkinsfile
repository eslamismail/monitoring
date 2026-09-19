pipeline {
    agent any

    triggers {
        pollSCM('* * * * *') // Poll SCM every minute
    }

    options {
        disableConcurrentBuilds(abortPrevious: true)
    }
    tools { nodejs 'nodejs' }
    

    stages {
        stage('Checkout SCM') {
            steps {
                // Pulls latest source code from SCM
                checkout scm
                sh 'sudo chown -R jenkins:jenkins . /var/lib/jenkins/.local || true'
                sh 'free -m || true'
            }
        }

        stage('MonitorApp Backend Build') {
            steps {
                dir('monitoring-adonis') {
                    echo 'Building MonitorApp Backend...'
                    // Ensure .env exists in the workspace
                    sh 'if [ ! -f .env ]; then cp .env.example .env; fi'
                    sh 'sudo rm -rf node_modules pnpm-lock.yaml'
                    sh 'sudo chown -R jenkins:jenkins .'
                    sh 'pnpm install'
                    sh 'LOG_FILE=/tmp/adonis_jenkins.log pnpm run build'
                    sh 'free -m || true'
                }
            }
        }

        stage('MonitorApp Frontend Build') {
            steps {
                dir('monitoring-vue') {
                    echo 'Building MonitorApp Frontend...'
                    sh 'sudo rm -rf node_modules pnpm-lock.yaml'
                    sh 'sudo chown -R jenkins:jenkins .'
                    sh 'pnpm install'
                    sh 'cp -f ../../.env.front .env'
                    sh 'pnpm run build'
                    sh 'free -m || true'
                }
            }
        }

        stage('MonitorApp Collector Setup') {
            steps {
                dir('monitoring-node-service') {
                    echo 'Installing MonitorApp Collector dependencies...'
                    sh 'sudo rm -rf node_modules pnpm-lock.yaml'
                    sh 'sudo chown -R jenkins:jenkins .'
                    sh 'pnpm install'
                    sh 'pnpm run build'
                    sh 'free -m || true'
                }
            }
        }

        stage('MonitorApp ML Service Setup') {
            steps {
                dir('monitoring-ml') {
                    echo 'Validating ML Service files...'
                    sh 'ls -R'
                }
            }
        }

        stage('Reporting & Artifacts') {
            steps {
                echo 'Archiving Build Artifacts...'
                // Archive Adonis and Vue builds for deployment
                archiveArtifacts artifacts: 'monitoring-adonis/build/**, monitoring-vue/dist/**', fingerprint: true, allowEmptyArchive: true
            }
        }

        stage('Deploy to /home/eslam/html/monitoring') {
            steps {
                script {
                    echo 'Starting Deployment...'

                    def webRootPath = '/home/eslam/html/monitoring'
                    def backendPath = "${webRootPath}/backend"
                    def frontendPath = "${webRootPath}/frontend"
                    def nodeServicePath = "${webRootPath}/monitoring-node-service"
                    def mlServicePath = "${webRootPath}/monitoring-ml"

                    // Ensure parent directories allow traversal (+x) and target web root exists with proper permissions
                    sh 'sudo chmod o+x /home/eslam /home/eslam/html || true'
                    sh "sudo mkdir -p ${webRootPath}"
                    sh "sudo chown -R jenkins:jenkins ${webRootPath}"
                    sh "sudo chmod -R 775 ${webRootPath}"

                    // Reload systemd daemon to prevent warnings about changed unit files on disk
                    sh 'sudo systemctl daemon-reload'

                    // Deploy Backend (Adonis)
                    echo "Deploying Backend to ${backendPath}..."
                    sh "sudo mkdir -p ${backendPath}"
                    sh "sudo chown -R jenkins:jenkins ${backendPath}"
                    // Stop service before sync — force stop and ignore failure if already inactive
                    sh 'sudo systemctl stop monitoring-backend || true'
                    sh "sudo rsync -rlptD --delete --exclude '.env' monitoring-adonis/build/ ${backendPath}/"
                    sh "sudo cp -f monitoring-adonis/pnpm-workspace.yaml ${backendPath}/pnpm-workspace.yaml"
                    // NOTE: .env is excluded from rsync --delete and NOT copied from workspace.
                    // Production .env must be created manually on the server with real values.
                  
                    sh """
                        cd ${backendPath}
                        rm -rf node_modules pnpm-lock.yaml
                        pnpm install
                        ls -a .
                        node ace migration:run --force
                    """

                    // Deploy Frontend (Vue)
                    echo "Deploying Frontend to ${frontendPath}..."
                    sh "sudo mkdir -p ${frontendPath}"
                    sh "sudo chown -R jenkins:jenkins ${frontendPath}"
                    sh "rsync -rlptD --delete monitoring-vue/dist/ ${frontendPath}/"

                    // Deploy Node Service
                    echo "Deploying Node Service to ${nodeServicePath}..."
                    sh "sudo mkdir -p ${nodeServicePath}"
                    sh "sudo mkdir -p ${nodeServicePath}/temp"
                    sh "sudo chown -R jenkins:jenkins ${nodeServicePath}"
                    // Stop service before sync to avoid file locks
                    sh "sudo systemctl stop monitoring-node-service || true"
                    sh "rsync -rlptD --delete --exclude 'node_modules' --exclude 'src .env' --exclude 'build.js' monitoring-node-service/ ${nodeServicePath}/"
                    sh "cp -f monitoring-node-service/pnpm-workspace.yaml ${nodeServicePath}/pnpm-workspace.yaml"
                   
                    sh """
                        cd ${nodeServicePath}
                        rm -rf node_modules pnpm-lock.yaml
                        pnpm install --production
                    """

                    // Deploy ML Service (Docker)
                    echo "Deploying ML Service to ${mlServicePath}..."
                    sh "sudo mkdir -p ${mlServicePath}"
                    sh "sudo chown -R jenkins:jenkins ${mlServicePath}"
                    
                    // Sync code and docker-compose
                    // We sync the monitoring-ml folder contents directly to mlServicePath
                    sh "rsync -rlptD --delete monitoring-ml/ ${mlServicePath}/"
                    sh "rsync -v docker-compose.yml ${webRootPath}/"
                    
                    // Ensure storage/models exists for persistence (but do NOT sync/delete from local as models are server-side)
                    sh "sudo mkdir -p ${webRootPath}/storage/models"
                    sh "sudo chown -R jenkins:jenkins ${webRootPath}/storage"

                    echo 'Finalizing systemd services...'
                    sh 'sudo systemctl daemon-reload'
                    sh 'sudo systemctl restart monitoring-backend monitoring-node-service'

                    echo 'Restarting ML Service with Docker...'
                    sh """
                        cd ${webRootPath}
                        sudo docker compose down || true
                        sudo docker system prune -a -f
                        sudo docker volume prune -a -f
                        sudo docker compose up -d --build
                    """

                    // Final permissions: transfer ownership of entire deployment directory to user eslam and group eslam
                    sh "sudo chown -R eslam:eslam ${webRootPath}"
                    sh "sudo chmod -R 775 ${webRootPath}"

                    echo 'Deployment completed.'
                }
            }
        }
    }

    post {
        success {
            echo 'Build completed successfully!'
            // script {
            //     try {
            //         mail to: 'eslam.ismail93@gmail.com',
            //              subject: "Success: Job '${env.JOB_NAME}' [#${env.BUILD_NUMBER}]",
            //              body: "The build completed successfully for job '${env.JOB_NAME}' [#${env.BUILD_NUMBER}].\n\nView details: ${env.BUILD_URL}"
            //     } catch (Exception e) {
            //         echo "Mail notification skipped (SMTP not configured): ${e.message}"
            //     }
            // }
            cleanWs()
        }
        failure {
            echo 'Build failed. Please check the console output.'
            // script {
            //     try {
            //         mail to: 'eslam.ismail93@gmail.com',
            //              subject: "Failure: Job '${env.JOB_NAME}' [#${env.BUILD_NUMBER}]",
            //              body: "The build failed for job '${env.JOB_NAME}' [#${env.BUILD_NUMBER}].\n\nCheck the console output at: ${env.BUILD_URL}"
            //     } catch (Exception e) {
            //         echo "Mail notification skipped (SMTP not configured): ${e.message}"
            //     }
            // }
            cleanWs()
        }
        always {
            echo 'Finalizing build process... '
            // Optional: Clean workspace after build to save disk space
            cleanWs()
        }
    }
}