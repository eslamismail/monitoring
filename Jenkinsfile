pipeline {
    agent any

    triggers {
        pollSCM('* * * * *') // Poll SCM every minute
    }

    options {
        disableConcurrentBuilds(abortPrevious: true)
        // Keep only the last 3 builds (logs and archived artifacts); older ones are deleted.
        buildDiscarder(logRotator(numToKeepStr: '3', artifactNumToKeepStr: '3'))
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
                    echo 'Starting zero-downtime deployment...'

                    def webRootPath = '/home/eslam/html/monitoring'
                    def frontendPath = "${webRootPath}/frontend"
                    def nodeServicePath = "${webRootPath}/monitoring-node-service"
                    def mlServicePath = "${webRootPath}/monitoring-ml"

                    // Parent directories must allow traversal (+x). No recursive chown of the web root:
                    // the live backend keeps running (and writing) while this stage runs.
                    sh 'sudo chmod o+x /home/eslam /home/eslam/html || true'
                    sh "sudo mkdir -p ${webRootPath}"
                    sh 'sudo systemctl daemon-reload'

                    // ── Backend (Adonis): blue/green ────────────────────────────────────────────
                    // Builds the idle colour next to the live one, migrates, health-checks it, switches
                    // nginx, then stops the old colour. Aborts with the old colour still live on failure.
                    echo 'Deploying Backend (blue/green)...'
                    sh "bash deploy/backend-blue-green.sh monitoring-adonis/build monitoring-adonis/pnpm-workspace.yaml ${webRootPath}"

                    // ── Frontend (Vue): assets first, index.html last ──────────────────────────
                    // New hashed assets are added next to the old ones, then index.html is swapped with
                    // an atomic rename. Tabs still running the previous build keep loading their chunks;
                    // assets untouched for 7 days are pruned.
                    echo "Deploying Frontend to ${frontendPath}..."
                    sh """
                        sudo mkdir -p ${frontendPath}
                        sudo chown -R jenkins:jenkins ${frontendPath}
                        rsync -rlptD --exclude 'index.html' monitoring-vue/dist/ ${frontendPath}/
                        cp -f monitoring-vue/dist/index.html ${frontendPath}/.index.html.new
                        mv -f ${frontendPath}/.index.html.new ${frontendPath}/index.html
                        find ${frontendPath}/assets -type f -mtime +7 -delete 2>/dev/null || true
                        sudo chown -R eslam:eslam ${frontendPath}
                        sudo chmod -R 775 ${frontendPath}
                    """

                    // ── Node Service (collector agent): install while running, then a quick restart ─
                    // Dependencies are installed before the restart, so the agent is down only for the
                    // restart itself (about a second) instead of the whole install.
                    echo "Deploying Node Service to ${nodeServicePath}..."
                    sh """
                        sudo mkdir -p ${nodeServicePath}/temp
                        sudo chown -R jenkins:jenkins ${nodeServicePath}
                        rsync -rlptD --delete --exclude 'node_modules' --exclude 'temp' --exclude 'src .env' --exclude 'build.js' monitoring-node-service/ ${nodeServicePath}/
                        cp -f monitoring-node-service/pnpm-workspace.yaml ${nodeServicePath}/pnpm-workspace.yaml
                        cd ${nodeServicePath} && pnpm install --production
                        sudo chown -R eslam:eslam ${nodeServicePath}
                        sudo chmod -R 775 ${nodeServicePath}
                        sudo systemctl restart monitoring-node-service
                    """

                    // ── ML Service (Docker): build while the old container serves, then swap ──────
                    echo "Deploying ML Service to ${mlServicePath}..."
                    sh """
                        sudo mkdir -p ${mlServicePath}
                        sudo chown -R jenkins:jenkins ${mlServicePath}
                        rsync -rlptD --delete monitoring-ml/ ${mlServicePath}/
                        sudo install -m 644 docker-compose.yml ${webRootPath}/docker-compose.yml
                        sudo mkdir -p ${webRootPath}/storage/models
                    """
                    sh """
                        cd ${webRootPath}
                        sudo docker network create monitor 2>/dev/null || true
                        # The slow part (image build) happens while the current container keeps serving.
                        sudo docker compose build ml-service
                        # Recreate only the ML container from the new image: a few seconds.
                        sudo docker compose up -d --no-deps ml-service
                        # Remove dangling images only. (system/volume prune -a would also wipe the build
                        # cache and other projects' images and volumes on this host.)
                        sudo docker image prune -f
                        sudo chown -R eslam:eslam ${mlServicePath} ${webRootPath}/storage
                        sudo chmod -R 775 ${mlServicePath}
                    """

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