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
                    sh "mkdir -p ${backendPath}"
                    sh "rsync -av --delete monitoring-adonis/build/ ${backendPath}/"
                    dir(backendPath) {
                        sh 'npm install --production'
                        sh 'node ace migration:run --force'
                        sh 'node ace db:seed'
                        // Restart or Start the backend service using PM2
                        sh 'pm2 restart monitoring-backend --update-env || pm2 start bin/server.js --name monitoring-backend'
                    }

                    // Deploy Frontend (Vue)
                    echo "Deploying Frontend to ${frontendPath}..."
                    sh "mkdir -p ${frontendPath}"
                    sh "rsync -av --delete monitoring-vue/dist/ ${frontendPath}/"

                    // Deploy Node Service
                    echo "Deploying Node Service to ${nodeServicePath}..."
                    sh "mkdir -p ${nodeServicePath}"
                    sh "rsync -av --delete --exclude 'node_modules' monitoring-node-service/ ${nodeServicePath}/"
                    dir(nodeServicePath) {
                        sh 'npm install --production'
                        // Restart or Start the node collector service using PM2
                        sh 'pm2 restart monitoring-node-service --update-env || pm2 start src/index.js --name monitoring-node-service'
                    }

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
