pipeline {
    agent any

    environment {
        // Define environment variables here
        // DB_CONNECTION = 'mysql'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build Metrics') {
             steps {
                 script {
                     // Optional: Clean up workspace before build
                     cleanWs()
                 }
             }
        }

        stage('Install Dependencies (Backend)') {
            steps {
                sh 'composer install --no-interaction --prefer-dist --optimize-autoloader'
                sh 'cp .env.example .env'
                sh 'php artisan key:generate'
            }
        }

        stage('Test (Backend)') {
            steps {
                // Ensure database is ready or use sqlite for testing
                 sh 'touch database/database.sqlite'
                 // sh 'php artisan migrate --env=testing --database=sqlite --force'
                 sh 'php artisan test'
            }
        }

        stage('Install Dependencies (Frontend)') {
            steps {
                sh 'npm ci'
            }
        }

        stage('Build (Frontend)') {
            steps {
                sh 'npm run build'
            }
        }

        stage('Deploy') {
            when {
                branch 'main' // Only deploy on main branch
            }
            steps {
                script {
                    echo 'Deploying to production...'
                    // Example Rsync Deployment
                    // sshagent(['your-ssh-credentials-id']) {
                    //    sh 'rsync -avz --exclude=.git ./ user@server:/path/to/deploy'
                    // }
                    
                    // Example Ansible Deployment
                    // ansiblePlaybook credentialsId: 'ansible-ssh-key', installation: 'ansible', inventory: 'inventory/production', playbook: '.ansible/playbook.yml'
                }
            
            }
        }
    }

    post {
        always {
            // Archive artifacts or test results
            junit 'tests/junit.xml' // Adjust path if using a specific reporter
            archiveArtifacts artifacts: 'public/build/**/*', fingerprint: true
        }
        success {
            echo 'Pipeline executed successfully!'
        }
        failure {
            echo 'Pipeline failed.'
        }
    }
}
