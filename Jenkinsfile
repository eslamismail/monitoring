pipeline {
    agent any
    
    environment {
        JENKINS_NODE_COOKIE = 'dontKillMe'
    }

    triggers {
        pollSCM('* * * * *') // Poll SCM every minute
    }

    tools { nodejs 'nodejs' }
    

    stages {
        stage('Checkout SCM') {
            steps {
                // Pulls latest source code from SCM
                checkout scm
            }
        }

        stage('Parallel Build Components') {
            parallel {
                stage('Adonis Backend Build') {
                    steps {
                        dir('monitoring-adonis') {
                            echo 'Building Adonis Backend...'
                            sh 'npm install'
                            // Use a temporary system path for logging during CI to avoid permission issues in the workspace
                            sh 'LOG_FILE=/tmp/adonis_jenkins.log node ace migration:run'
                            sh 'LOG_FILE=/tmp/adonis_jenkins.log npm run build'
                        }
                    }
                }

                stage('Vue Frontend Build') {
                    steps {
                        dir('monitoring-vue') {
                            echo 'Building Vue Frontend...'
                            sh 'npm install'
                            sh 'npm run build -- --mode production'
                        }
                    }
                }

                stage('Node Service Setup') {
                    steps {
                        dir('monitoring-node-service') {
                            echo 'Installing Node Service dependencies...'
                            sh 'npm install'
                        }
                    }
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
                    def nodeServicePath = '/var/www/html/node-service'

                    // Deploy Backend (Adonis)
                    echo "Deploying Backend to ${backendPath}..."
                    sh "sudo mkdir -p ${backendPath}"
                    sh "sudo chown -R jenkins:jenkins ${backendPath}"
                    // Stop service before sync to avoid file locks
                    sh "sudo systemctl stop monitoring-backend || true"
                    sh "sudo rsync -rlptD --delete monitoring-adonis/build/ ${backendPath}/"
                    
                  
                    dir(backendPath) {
                        sh 'sudo npm install --production'
                        sh 'sudo node ace migration:run --force'
                        sh 'sudo node ace db:seed'
                    }

                    // Deploy Frontend (Vue)
                    echo "Deploying Frontend to ${frontendPath}..."
                    sh "sudo mkdir -p ${frontendPath}"
                    sh "sudo chown -R jenkins:jenkins ${frontendPath}"
                    sh "sudo rsync -rlptD --delete monitoring-vue/dist/ ${frontendPath}/"

                    // Deploy Node Service
                    echo "Deploying Node Service to ${nodeServicePath}..."
                    sh "sudo mkdir -p ${nodeServicePath}"
                    sh "sudo chown -R jenkins:jenkins ${nodeServicePath}"
                    // Stop service before sync to avoid file locks
                    sh "sudo systemctl stop monitoring-node-service || true"
                    sh "sudo rsync -rlptD --delete --exclude 'node_modules' monitoring-node-service/ ${nodeServicePath}/"
                   
                    dir(nodeServicePath) {
                        sh 'sudo npm install --production'
                    }

                    echo 'Finalizing systemd services...'
                    sh 'sudo systemctl daemon-reload'
                    sh 'sudo systemctl restart monitoring-backend monitoring-node-service'

                    echo 'Deployment completed.'
                }
            }
        }
    }

    post {
        success {
            echo 'Build completed successfully!'
        }
        failure {
            echo 'Build failed. Please check the console output.'
        }
        always {
            echo 'Finalizing build process... '
            // Optional: Clean workspace after build to save disk space
            // cleanWs()
        }
    }
}
