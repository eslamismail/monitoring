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
                stage('monitorapp.app Backend Build') {
                    steps {
                        dir('monitoring-adonis') {
                            echo 'Building monitorapp.app Backend...'
                            sh 'npm install'
                            // Use a temporary system path for logging during CI to avoid permission issues in the workspace
                            sh 'LOG_FILE=/tmp/adonis_jenkins.log node ace migration:run'
                            sh 'LOG_FILE=/tmp/adonis_jenkins.log npm run build'
                        }
                    }
                }

                stage('monitorapp.app Frontend Build') {
                    steps {
                        dir('monitoring-vue') {
                            echo 'Building monitorapp.app Frontend...'
                            sh 'npm install'
                            sh 'npm run build -- --mode production'
                        }
                    }
                }

                stage('monitorapp.app Collector Setup') {
                    steps {
                        dir('monitoring-node-service') {
                            echo 'Installing monitorapp.app Collector dependencies...'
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
                    sh "rsync -rlptD --delete monitoring-adonis/build/ ${backendPath}/"
                    
                  
                    dir(backendPath) {
                        sh 'npm install --production'
                        sh 'node ace migration:run --force'
                        sh 'node ace db:seed'
                    }

                    // Deploy Frontend (Vue)
                    echo "Deploying Frontend to ${frontendPath}..."
                    sh "sudo mkdir -p ${frontendPath}"
                    sh "sudo chown -R jenkins:jenkins ${frontendPath}"
                    sh "rsync -rlptD --delete monitoring-vue/dist/ ${frontendPath}/"

                    // Deploy Node Service
                    echo "Deploying Node Service to ${nodeServicePath}..."
                    sh "sudo mkdir -p ${nodeServicePath}"
                    sh "sudo chown -R jenkins:jenkins ${nodeServicePath}"
                    // Stop service before sync to avoid file locks
                    sh "sudo systemctl stop monitoring-node-service || true"
                    sh "rsync -rlptD --delete --exclude 'node_modules' monitoring-node-service/ ${nodeServicePath}/"
                   
                    dir(nodeServicePath) {
                        sh 'npm install --production'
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
