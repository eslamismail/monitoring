import '@adonisjs/core/types/http'

type ParamValue = string | number | bigint | boolean

export type ScannedRoutes = {
  ALL: {
    'auth.register': { paramsTuple?: []; params?: {} }
    'auth.login': { paramsTuple?: []; params?: {} }
    'social_auth.redirect': { paramsTuple?: []; params?: {} }
    'social_auth.callback': { paramsTuple?: []; params?: {} }
    'auth.me': { paramsTuple?: []; params?: {} }
    'auth.update_profile': { paramsTuple?: []; params?: {} }
    'auth.logout': { paramsTuple?: []; params?: {} }
    'dashboard.index': { paramsTuple?: []; params?: {} }
    'dashboard.devices': { paramsTuple?: []; params?: {} }
    'dashboard.chart': { paramsTuple?: []; params?: {} }
    'devices.index': { paramsTuple?: []; params?: {} }
    'agent.download': { paramsTuple?: []; params?: {} }
    'devices.store': { paramsTuple?: []; params?: {} }
    'devices.get_ai_predictions': { paramsTuple?: []; params?: {} }
    'devices.test_connection': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.toggle_status': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.poll': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.trigger_heavy_log': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.run_speed_test': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.train': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.processes': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.logs': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.metrics_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.prediction_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.active_users': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent.test_agent': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.index': { paramsTuple?: []; params?: {} }
    'alerts.store': { paramsTuple?: []; params?: {} }
    'alerts.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.toggle': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.index': { paramsTuple?: []; params?: {} }
    'incidents.stats': { paramsTuple?: []; params?: {} }
    'incidents.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.forensic': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.acknowledge': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.resolve': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'settings.public': { paramsTuple?: []; params?: {} }
    'settings.index': { paramsTuple?: []; params?: {} }
    'settings.update': { paramsTuple?: []; params?: {} }
    'settings.test_smtp': { paramsTuple?: []; params?: {} }
    'users.index': { paramsTuple?: []; params?: {} }
    'users.store': { paramsTuple?: []; params?: {} }
    'users.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.update_subscription': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.cancel_subscription': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'docker.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'docker.verify': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'docker.logs': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'containerId': ParamValue} }
    'docker.action': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'id': ParamValue,'containerId': ParamValue,'action': ParamValue} }
    'webservers.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'webservers.action': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'id': ParamValue,'name': ParamValue,'action': ParamValue} }
    'tools.ip_lookup': { paramsTuple?: []; params?: {} }
    'tools.speedtest_ping': { paramsTuple?: []; params?: {} }
    'tools.speedtest_download': { paramsTuple?: []; params?: {} }
    'tools.speedtest_upload': { paramsTuple?: []; params?: {} }
    'subscriptions.plans': { paramsTuple?: []; params?: {} }
    'subscriptions.current': { paramsTuple?: []; params?: {} }
    'subscriptions.subscribe': { paramsTuple?: []; params?: {} }
    'subscriptions.store': { paramsTuple?: []; params?: {} }
    'subscriptions.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'subscriptions.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tickets.index': { paramsTuple?: []; params?: {} }
    'tickets.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tickets.store': { paramsTuple?: []; params?: {} }
    'tickets.store_reply': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tickets.update_status': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tickets.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  POST: {
    'auth.register': { paramsTuple?: []; params?: {} }
    'auth.login': { paramsTuple?: []; params?: {} }
    'auth.logout': { paramsTuple?: []; params?: {} }
    'devices.store': { paramsTuple?: []; params?: {} }
    'devices.test_connection': { paramsTuple?: []; params?: {} }
    'devices.toggle_status': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.poll': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.trigger_heavy_log': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.run_speed_test': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.train': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.store': { paramsTuple?: []; params?: {} }
    'incidents.acknowledge': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.resolve': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'settings.test_smtp': { paramsTuple?: []; params?: {} }
    'users.store': { paramsTuple?: []; params?: {} }
    'docker.verify': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'docker.action': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'id': ParamValue,'containerId': ParamValue,'action': ParamValue} }
    'webservers.action': { paramsTuple: [ParamValue,ParamValue,ParamValue]; params: {'id': ParamValue,'name': ParamValue,'action': ParamValue} }
    'tools.speedtest_upload': { paramsTuple?: []; params?: {} }
    'subscriptions.subscribe': { paramsTuple?: []; params?: {} }
    'subscriptions.store': { paramsTuple?: []; params?: {} }
    'tickets.store': { paramsTuple?: []; params?: {} }
    'tickets.store_reply': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  GET: {
    'social_auth.redirect': { paramsTuple?: []; params?: {} }
    'social_auth.callback': { paramsTuple?: []; params?: {} }
    'auth.me': { paramsTuple?: []; params?: {} }
    'dashboard.index': { paramsTuple?: []; params?: {} }
    'dashboard.devices': { paramsTuple?: []; params?: {} }
    'dashboard.chart': { paramsTuple?: []; params?: {} }
    'devices.index': { paramsTuple?: []; params?: {} }
    'agent.download': { paramsTuple?: []; params?: {} }
    'devices.get_ai_predictions': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.processes': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.logs': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.metrics_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.prediction_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.active_users': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent.test_agent': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.index': { paramsTuple?: []; params?: {} }
    'alerts.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.index': { paramsTuple?: []; params?: {} }
    'incidents.stats': { paramsTuple?: []; params?: {} }
    'incidents.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.forensic': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'settings.public': { paramsTuple?: []; params?: {} }
    'settings.index': { paramsTuple?: []; params?: {} }
    'users.index': { paramsTuple?: []; params?: {} }
    'users.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'docker.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'docker.logs': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'containerId': ParamValue} }
    'webservers.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tools.ip_lookup': { paramsTuple?: []; params?: {} }
    'tools.speedtest_ping': { paramsTuple?: []; params?: {} }
    'tools.speedtest_download': { paramsTuple?: []; params?: {} }
    'subscriptions.plans': { paramsTuple?: []; params?: {} }
    'subscriptions.current': { paramsTuple?: []; params?: {} }
    'tickets.index': { paramsTuple?: []; params?: {} }
    'tickets.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  HEAD: {
    'social_auth.redirect': { paramsTuple?: []; params?: {} }
    'social_auth.callback': { paramsTuple?: []; params?: {} }
    'auth.me': { paramsTuple?: []; params?: {} }
    'dashboard.index': { paramsTuple?: []; params?: {} }
    'dashboard.devices': { paramsTuple?: []; params?: {} }
    'dashboard.chart': { paramsTuple?: []; params?: {} }
    'devices.index': { paramsTuple?: []; params?: {} }
    'agent.download': { paramsTuple?: []; params?: {} }
    'devices.get_ai_predictions': { paramsTuple?: []; params?: {} }
    'devices.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.processes': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.logs': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.metrics_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.prediction_history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'devices.active_users': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'agent.test_agent': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.index': { paramsTuple?: []; params?: {} }
    'alerts.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.index': { paramsTuple?: []; params?: {} }
    'incidents.stats': { paramsTuple?: []; params?: {} }
    'incidents.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.history': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'incidents.forensic': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'settings.public': { paramsTuple?: []; params?: {} }
    'settings.index': { paramsTuple?: []; params?: {} }
    'users.index': { paramsTuple?: []; params?: {} }
    'users.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'docker.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'docker.logs': { paramsTuple: [ParamValue,ParamValue]; params: {'id': ParamValue,'containerId': ParamValue} }
    'webservers.metrics': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tools.ip_lookup': { paramsTuple?: []; params?: {} }
    'tools.speedtest_ping': { paramsTuple?: []; params?: {} }
    'tools.speedtest_download': { paramsTuple?: []; params?: {} }
    'subscriptions.plans': { paramsTuple?: []; params?: {} }
    'subscriptions.current': { paramsTuple?: []; params?: {} }
    'tickets.index': { paramsTuple?: []; params?: {} }
    'tickets.show': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  PUT: {
    'auth.update_profile': { paramsTuple?: []; params?: {} }
    'devices.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.toggle': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'settings.update': { paramsTuple?: []; params?: {} }
    'users.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.update_subscription': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'subscriptions.update': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tickets.update_status': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
  DELETE: {
    'devices.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'alerts.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'users.cancel_subscription': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'subscriptions.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
    'tickets.destroy': { paramsTuple: [ParamValue]; params: {'id': ParamValue} }
  }
}
declare module '@adonisjs/core/types/http' {
  export interface RoutesList extends ScannedRoutes {}
}