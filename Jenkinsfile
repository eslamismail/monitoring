pipeline {
    agent any

    /* 
    Optional: If using the Jenkins NodeJS plugin, uncomment the line below to specify a version
    tools { nodejs 'NodeJS 20' }
    */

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
                            sh 'npm run build'
                        }
                    }
                }

                stage('Vue Frontend Build') {
                    steps {
                        dir('monitoring-vue') {
                            echo 'Building Vue Frontend...'
                            sh 'npm install'
                            sh 'npm run build'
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
    }

    post {
        success {
            echo 'Build completed successfully!'
        }
        failure {
            echo 'Build failed. Please check the console output.'
        }
        always {
            echo 'Finalizing build process...'
            // Optional: Clean workspace after build to save disk space
            // cleanWs()
        }
    }
}
