pipeline {
    agent any

    triggers {
        pollSCM('H/2 * * * *') // every 2 minutes with Jenkins hash
    }

    options {
        disableConcurrentBuilds()
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '10'))
    }

    environment {
        BACKEND_PATH      = '/var/www/html/backend'
        FRONTEND_PATH     = '/var/www/html/frontend'
        NODE_SERVICE_PATH = '/var/www/html/monitoring-node-service'
        ML_SERVICE_PATH   = '/var/www/html/monitoring-ml'
        WEB_ROOT_PATH     = '/var/www/html'
    }

    tools {
        nodejs 'nodejs'
    }

    stages {

        stage('Setup PNPM') {
            steps {
                sh '''
                    corepack enable
                    corepack prepare pnpm@latest --activate
                    pnpm --version
                '''
            }
        }

        stage('Checkout SCM') {
            steps {
                checkout scm

                sh '''
                    sudo chown -R jenkins:jenkins .
                    git rev-parse HEAD
                '''
            }
        }

        stage('Build Backend') {
            steps {
                dir('monitoring-adonis') {

                    sh '''
                        if [ ! -f .env ]; then
                            cp .env.example .env
                        fi

                        pnpm install --only-built-dependencies @swc/core,esbuild,@parcel/watcher
                        pnpm run build
                    '''
                }
            }
        }

        stage('Build Frontend') {
            steps {
                dir('monitoring-vue') {

                    sh '''
                        pnpm install --only-built-dependencies @swc/core,esbuild,@parcel/watcher
                        pnpm run build --mode production
                    '''
                }
            }
        }

        stage('Build Node Service') {
            steps {
                dir('monitoring-node-service') {

                    sh '''
                        pnpm install --only-built-dependencies @swc/core,esbuild,@parcel/watcher
                        pnpm run build
                    '''
                }
            }
        }

        stage('Validate ML Service') {
            steps {
                dir('monitoring-ml') {
                    sh 'ls -lah'
                }
            }
        }

        stage('Archive Artifacts') {
            steps {
                archiveArtifacts(
                    artifacts: 'monitoring-adonis/build/**, monitoring-vue/dist/**',
                    fingerprint: true,
                    allowEmptyArchive: false
                )
            }
        }

        stage('Deploy') {
            steps {

                script {

                    echo 'Starting deployment...'

                    /*
                     |--------------------------------------------------------------------------
                     | Backend
                     |--------------------------------------------------------------------------
                     */

                    sh """
                        sudo mkdir -p ${BACKEND_PATH}
                        sudo chown -R jenkins:jenkins ${BACKEND_PATH}

                        sudo systemctl stop monitoring-backend || true

                        rsync -av --delete \
                            monitoring-adonis/build/ \
                            ${BACKEND_PATH}/

                        cp monitoring-adonis/.env ${BACKEND_PATH}/.env
                    """

                    dir("${BACKEND_PATH}") {

                        sh '''
                            pnpm install --prod --only-built-dependencies @swc/core,esbuild,@parcel/watcher

                            node ace migration:run --force
                        '''
                    }

                    /*
                     |--------------------------------------------------------------------------
                     | Frontend
                     |--------------------------------------------------------------------------
                     */

                    sh """
                        sudo mkdir -p ${FRONTEND_PATH}
                        sudo chown -R jenkins:jenkins ${FRONTEND_PATH}

                        rsync -av --delete \
                            monitoring-vue/dist/ \
                            ${FRONTEND_PATH}/
                    """

                    /*
                     |--------------------------------------------------------------------------
                     | Node Service
                     |--------------------------------------------------------------------------
                     */

                    sh """
                        sudo mkdir -p ${NODE_SERVICE_PATH}
                        sudo mkdir -p ${NODE_SERVICE_PATH}/temp

                        sudo chown -R jenkins:jenkins ${NODE_SERVICE_PATH}

                        sudo systemctl stop monitoring-node-service || true

                        rsync -av --delete \
                            --exclude=node_modules \
                            monitoring-node-service/ \
                            ${NODE_SERVICE_PATH}/
                    """

                    dir("${NODE_SERVICE_PATH}") {

                        sh '''
                            pnpm install --prod --only-built-dependencies @swc/core,esbuild,@parcel/watcher
                        '''
                    }

                    /*
                     |--------------------------------------------------------------------------
                     | ML Service
                     |--------------------------------------------------------------------------
                     */

                    sh """
                        sudo mkdir -p ${ML_SERVICE_PATH}
                        sudo chown -R jenkins:jenkins ${ML_SERVICE_PATH}

                        rsync -av --delete \
                            monitoring-ml/ \
                            ${ML_SERVICE_PATH}/

                        rsync -av docker-compose.yml ${WEB_ROOT_PATH}/

                        sudo mkdir -p ${WEB_ROOT_PATH}/storage/models
                    """

                    /*
                     |--------------------------------------------------------------------------
                     | Restart Services
                     |--------------------------------------------------------------------------
                     */

                    sh '''
                        sudo systemctl daemon-reload

                        sudo systemctl restart monitoring-backend
                        sudo systemctl restart monitoring-node-service
                    '''

                    /*
                     |--------------------------------------------------------------------------
                     | Docker Deploy
                     |--------------------------------------------------------------------------
                     */

                    dir("${WEB_ROOT_PATH}") {

                        sh '''
                            sudo docker compose pull || true

                            sudo docker compose down

                            sudo docker compose up -d --build
                        '''
                    }

                    echo 'Deployment completed successfully.'
                }
            }
        }
    }

    post {

        success {
            echo 'Build completed successfully!'
        }

        failure {
            echo 'Build failed.'
        }

        always {
            echo 'Pipeline finished.'
        }
    }
}