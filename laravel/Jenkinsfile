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
                    sshagent(['ansible-ssh-key']) {
                        // 1. Sync files to server
                        // Note: Ensure user has write permissions to target directory
                        sh 'rsync -avz --no-perms --no-owner --no-group --exclude=".git" --exclude=".ansible" --exclude="node_modules" --exclude="tests" --exclude="storage/logs/*.log" ./ user@server:/var/www/html/monitoring'
                        
                        // 2. Run post-deployment commands via SSH
                        sh '''
                            ssh -o StrictHostKeyChecking=no user@server "
                                cd /var/www/html/monitoring &&
                                composer install --no-dev --optimize-autoloader &&
                                php artisan migrate --force &&
                                php artisan config:cache &&
                                php artisan route:cache &&
                                php artisan view:cache &&
                                php artisan event:cache &&
                                # check if supervisor is running before restarting
                                if systemctl is-active --quiet supervisor; then supervisorctl restart monitoring-worker:; fi &&
                                if systemctl is-active --quiet php8.2-fpm; then service php8.2-fpm reload; fi
                            "
                        '''
                    }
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
