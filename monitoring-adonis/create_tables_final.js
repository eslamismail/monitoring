const mysql = require('mysql2/promise');

async function run() {
  const connection = await mysql.createConnection({
    host: '127.0.0.1',
    user: 'root',
    password: 'root',
    database: 'Monitor',
    port: 3306
  });

  const sqls = [
    'DROP TABLE IF EXISTS role_permissions',
    'DROP TABLE IF EXISTS model_permissions',
    'DROP TABLE IF EXISTS model_roles',
    'DROP TABLE IF EXISTS permissions',
    'DROP TABLE IF EXISTS roles',
    
    `CREATE TABLE roles (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      guard_name VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE permissions (
      id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(255) NOT NULL UNIQUE,
      guard_name VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE model_roles (
      role_id INT UNSIGNED NOT NULL,
      model_id INT UNSIGNED NOT NULL,
      model_type VARCHAR(100) NOT NULL,
      PRIMARY KEY (role_id, model_id, model_type),
      CONSTRAINT fk_model_roles_role_id FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE model_permissions (
      permission_id INT UNSIGNED NOT NULL,
      model_id INT UNSIGNED NOT NULL,
      model_type VARCHAR(100) NOT NULL,
      PRIMARY KEY (permission_id, model_id, model_type),
      CONSTRAINT fk_model_permissions_permission_id FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,

    `CREATE TABLE role_permissions (
      role_id INT UNSIGNED NOT NULL,
      permission_id INT UNSIGNED NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      CONSTRAINT fk_role_permissions_role_id FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE,
      CONSTRAINT fk_role_permissions_permission_id FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
  ];

  for (const sql of sqls) {
    try {
      console.log('Executing:', sql.substring(0, 50) + '...');
      await connection.execute(sql);
    } catch (error) {
      console.error('FAILED:', sql.substring(0, 50) + '...');
      console.error('Error:', error.message);
      console.error('SQL State:', error.sqlState);
      console.error('Code:', error.code);
      await connection.end();
      process.exit(1);
    }
  }

  console.log('All tables created successfully!');
  await connection.end();
}

run();
