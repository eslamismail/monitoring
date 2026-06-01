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
                    sh 'rm -rf node_modules pnpm-lock.yaml'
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
                    sh 'rm -rf node_modules pnpm-lock.yaml'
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

        stage('Deploy to /var/www/html') {
            steps {
                script {
                    echo 'Starting Deployment...'

                    def backendPath = '/var/www/html/backend'
                    def frontendPath = '/var/www/html/frontend'
                    def nodeServicePath = '/var/www/html/monitoring-node-service'
                    def mlServicePath = '/var/www/html/monitoring-ml'

                    // Deploy Backend (Adonis)
                    echo "Deploying Backend to ${backendPath}..."
                    sh "sudo mkdir -p ${backendPath}"
                    sh "sudo chown -R jenkins:jenkins ${backendPath}"
                    // Stop service before sync — force kill if graceful stop takes too long
                    sh 'sudo systemctl kill -s SIGKILL monitoring-backend'
                    sh "rsync -rlptD --delete --exclude '.env' monitoring-adonis/build/ ${backendPath}/"
                    sh "cp -f monitoring-adonis/pnpm-workspace.yaml ${backendPath}/pnpm-workspace.yaml"
                    // NOTE: .env is excluded from rsync --delete and NOT copied from workspace.
                    // Production .env must be created manually on the server with real values.
                  
                    dir(backendPath) {
                        sh 'rm -rf node_modules pnpm-lock.yaml'
                        sh 'pnpm install'
                        sh 'ls -a .'
                        sh 'node ace migration:run --force'
                    }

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
                    sh "sudo systemctl kill -s SIGKILL monitoring-node-service || true"
                    sh "rsync -rlptD --delete --exclude 'node_modules' --exclude 'src .env' --exclude 'build.js' monitoring-node-service/ ${nodeServicePath}/"
                    sh "cp -f monitoring-node-service/pnpm-workspace.yaml ${nodeServicePath}/pnpm-workspace.yaml"
                   
                    dir(nodeServicePath) {
                        sh 'rm -rf node_modules pnpm-lock.yaml'
                        sh 'pnpm install --production'
                    }

                    sh "sudo chown -R eslam:eslam ${nodeServicePath}"
                    // Deploy ML Service (Docker)
                    def webRootPath = '/var/www/html'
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

                    echo 'Setting up MSSQL permissions...'
                    sh "sudo mkdir -p ${webRootPath}/mssql-data"
                    sh "sudo chown -R 10001:0 ${webRootPath}/mssql-data"
                    sh "sudo chmod -R 770 ${webRootPath}/mssql-data"


                    echo 'Finalizing systemd services...'
                    sh 'sudo systemctl daemon-reload'
                    sh 'sudo systemctl restart monitoring-backend monitoring-node-service'
                    dir(webRootPath) {
                        echo 'Restarting ML Service with Docker...'
                        sh 'sudo docker compose down || true'
                        sh 'sudo docker system prune -a -f'
                        sh 'sudo docker volume prune -a -f'
                        sh 'sudo docker compose up -d --build'
                    }


                    echo 'Deployment completed.'
                }
            }
        }
    }

    post {
        success {
            echo 'Build completed successfully!'
            mail to: 'eslam.ismail93@gmail.com',
                 subject: "Success: Job '${env.JOB_NAME}' [#${env.BUILD_NUMBER}]",
                 body: "The build completed successfully for job '${env.JOB_NAME}' [#${env.BUILD_NUMBER}].\n\nView details: ${env.BUILD_URL}"
            cleanWs()
        }
        failure {
            echo 'Build failed. Please check the console output.'
            mail to: 'eslam.ismail93@gmail.com',
                 subject: "Failure: Job '${env.JOB_NAME}' [#${env.BUILD_NUMBER}]",
                 body: "The build failed for job '${env.JOB_NAME}' [#${env.BUILD_NUMBER}].\n\nCheck the console output at: ${env.BUILD_URL}"
            // Optional: Clean workspace after build to save disk space
            cleanWs()
        }
        always {
            echo 'Finalizing build process... '
            // Optional: Clean workspace after build to save disk space
            cleanWs()
        }
    }
}