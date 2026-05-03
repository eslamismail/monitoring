import vine from '@vinejs/vine'

/**
 * Validator for creating a new device
 */
export const storeDeviceValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(2).maxLength(100).optional(),
    connection_type: vine.enum(['snmp', 'winrm', 'local_agent']).optional(),
    hostname: vine.string().trim().optional(),
    ip_address: vine.string().trim(),
    snmp_version: vine.number().range([1, 3]).optional(),
    snmp_community: vine.string().trim().optional(),
    snmp_port: vine.number().range([1, 65535]).optional(),
    snmp_timeout: vine.number().min(1).optional(),
    snmp_retries: vine.number().min(0).optional(),
    snmp_username: vine.string().trim().optional(),
    snmp_auth_protocol: vine.enum(['MD5', 'SHA']).optional(),
    snmp_auth_password: vine.string().optional(),
    snmp_priv_protocol: vine.enum(['DES', 'AES']).optional(),
    snmp_priv_password: vine.string().optional(),
    snmp_security_level: vine.enum(['noAuthNoPriv', 'authNoPriv', 'authPriv']).optional(),
    device_group_id: vine.number().optional(),
    polling_interval: vine.number().min(1).optional(),
    winrm_port: vine.number().range([1, 65535]).optional(),
    winrm_use_https: vine.boolean().optional(),
    winrm_username: vine.string().trim().optional(),
    winrm_password: vine.string().optional(),
    winrm_verify_ssl: vine.boolean().optional(),
    agent_port: vine.number().range([1, 65535]).optional(),
    agent_token: vine.string().trim().optional(),
    agent_use_https: vine.boolean().optional(),
    db_monitor: vine.boolean().optional(),
    db_type: vine.string().trim().optional(),
    db_host: vine.string().trim().optional(),
    db_port: vine.number().range([1, 65535]).optional(),
    db_username: vine.string().trim().optional(),
    db_password: vine.string().optional(),
    databases: vine
      .array(
        vine.object({
          id: vine.number().optional(),
          label: vine.string().trim().maxLength(100),
          db_type: vine.string().trim(),
          db_host: vine.string().trim(),
          db_port: vine.number().range([1, 65535]),
          db_username: vine.string().trim().optional(),
          db_password: vine.string().optional(),
          is_active: vine.boolean().optional(),
        })
      )
      .optional(),
  })
)

/**
 * Validator for updating an existing device
 */
export const updateDeviceValidator = vine.compile(
  vine.object({
    name: vine.string().trim().minLength(2).maxLength(100).optional(),
    connection_type: vine.enum(['snmp', 'winrm', 'local_agent']).optional(),
    hostname: vine.string().trim().optional(),
    ip_address: vine.string().trim().optional(),
    snmp_version: vine.number().range([1, 3]).optional(),
    snmp_community: vine.string().trim().optional(),
    snmp_port: vine.number().range([1, 65535]).optional(),
    snmp_timeout: vine.number().min(1).optional(),
    snmp_retries: vine.number().min(0).optional(),
    snmp_username: vine.string().trim().optional(),
    snmp_auth_protocol: vine.enum(['MD5', 'SHA']).optional(),
    snmp_auth_password: vine.string().optional(),
    snmp_priv_protocol: vine.enum(['DES', 'AES']).optional(),
    snmp_priv_password: vine.string().optional(),
    snmp_security_level: vine.enum(['noAuthNoPriv', 'authNoPriv', 'authPriv']).optional(),
    device_group_id: vine.number().optional(),
    polling_interval: vine.number().min(1).optional(),
    status: vine.string().optional(),
    notes: vine.string().maxLength(1000).optional(),
    winrm_port: vine.number().range([1, 65535]).optional(),
    winrm_use_https: vine.boolean().optional(),
    winrm_username: vine.string().trim().optional(),
    winrm_password: vine.string().optional(),
    winrm_verify_ssl: vine.boolean().optional(),
    agent_port: vine.number().range([1, 65535]).optional(),
    agent_token: vine.string().trim().optional(),
    agent_use_https: vine.boolean().optional(),
    db_monitor: vine.boolean().optional(),
    db_type: vine.string().trim().optional(),
    db_host: vine.string().trim().optional(),
    db_port: vine.number().range([1, 65535]).optional(),
    db_username: vine.string().trim().optional(),
    db_password: vine.string().optional(),
    databases: vine
      .array(
        vine.object({
          id: vine.number().optional(),
          label: vine.string().trim().maxLength(100),
          db_type: vine.string().trim(),
          db_host: vine.string().trim(),
          db_port: vine.number().range([1, 65535]),
          db_username: vine.string().trim().optional(),
          db_password: vine.string().optional(),
          is_active: vine.boolean().optional(),
        })
      )
      .optional(),
  })
)

/**
 * Validator for testing a device connection
 */
export const testConnectionValidator = vine.compile(
  vine.object({
    ip_address: vine.string().trim(),
    snmp_version: vine.number().range([1, 3]).optional(),
    snmp_community: vine.string().trim().optional(),
    snmp_port: vine.number().range([1, 65535]).optional(),
    snmp_timeout: vine.number().min(1).optional(),
    snmp_retries: vine.number().min(0).optional(),
    snmp_username: vine.string().trim().optional(),
    snmp_auth_protocol: vine.enum(['MD5', 'SHA']).optional(),
    snmp_auth_password: vine.string().optional(),
    snmp_priv_protocol: vine.enum(['DES', 'AES']).optional(),
    snmp_priv_password: vine.string().optional(),
    snmp_security_level: vine.enum(['noAuthNoPriv', 'authNoPriv', 'authPriv']).optional(),
    winrm_port: vine.number().range([1, 65535]).optional(),
    winrm_use_https: vine.boolean().optional(),
    winrm_username: vine.string().trim().optional(),
    winrm_password: vine.string().optional(),
    winrm_verify_ssl: vine.boolean().optional(),
    agent_port: vine.number().range([1, 65535]).optional(),
    agent_token: vine.string().trim().optional(),
    agent_use_https: vine.boolean().optional(),
    db_monitor: vine.boolean().optional(),
    db_type: vine.string().trim().optional(),
    db_port: vine.number().range([1, 65535]).optional(),
    db_username: vine.string().trim().optional(),
    db_password: vine.string().optional(),
    connection_type: vine.enum(['snmp', 'winrm', 'local_agent']).optional(),
  })
)
