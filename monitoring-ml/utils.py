import numpy as np
import pandas as pd
from datetime import datetime
from typing import List, Dict, Any, Tuple
from config import ml_config, WINDOW_SIZE, FEATURE_COUNT

class DoubleExponentialSmoothing:
    def __init__(self, alpha=None, beta=None):
        self.alpha = alpha if alpha is not None else ml_config.smoothing.alpha
        self.beta = beta if beta is not None else ml_config.smoothing.beta
        self.level = 0
        self.trend = 0
        self.initialized = False

    def fit(self, data: List[float]):
        if not data:
            return
        self.level = data[0]
        self.trend = data[1] - data[0] if len(data) > 1 else 0
        self.initialized = True
        for i in range(1, len(data)):
            self.update(data[i])

    def update(self, value: float):
        if not self.initialized:
            self.level = value
            self.initialized = True
            return
        last_level = self.level
        self.level = self.alpha * value + (1 - self.alpha) * (self.level + self.trend)
        self.trend = self.beta * (self.level - last_level) + (1 - self.beta) * self.trend

    def predict(self, steps_ahead: int) -> float:
        if not self.initialized:
            return 0
        return self.level + steps_ahead * self.trend

class DataScaler:
    def __init__(self, feature_count: int):
        self.feature_count = feature_count
        self.means = np.zeros(feature_count)
        self.stds = np.ones(feature_count)

    def fit(self, data: np.ndarray):
        # Expecting (rows, feature_count)
        self.means = np.mean(data, axis=0)
        self.stds = np.std(data, axis=0) + 1e-8

    def transform(self, data: np.ndarray) -> np.ndarray:
        return (data - self.means) / self.stds

    def inverse_transform(self, data: np.ndarray) -> np.ndarray:
        return data * self.stds + self.means

    def to_json(self) -> Dict[str, Any]:
        return {
            "means": self.means.tolist(),
            "stds": self.stds.tolist(),
            "featureCount": self.feature_count
        }

    @staticmethod
    def from_json(json_data: Dict[str, Any]):
        scaler = DataScaler(json_data["featureCount"])
        scaler.means = np.array(json_data["means"])
        scaler.stds = np.array(json_data["stds"])
        return scaler

def process_metrics(raw_metrics: List[Dict[str, Any]], specs: Dict[str, Any]) -> List[Dict[str, Any]]:
    rolling_window = ml_config.data.rollingAvgWindow
    grouped = {}

    for m in raw_metrics:
        # collected_at can be ISO string or millisecond timestamp
        collected_at = m['collected_at']
        if isinstance(collected_at, str):
            dt = datetime.fromisoformat(collected_at.replace('Z', '+00:00'))
            millis = int(dt.timestamp() * 1000)
        else:
            millis = int(collected_at)
            dt = datetime.fromtimestamp(millis / 1000.0)

        # 5m intervals
        time_key = str(millis // 300000)
        if time_key not in grouped:
            grouped[time_key] = {
                "timestamp": millis,
                "hour": dt.hour,
                "day_of_week": dt.weekday(), # 0-6
                "cpu": ml_config.defaults.cpu,
                "memory": ml_config.defaults.memory,
                "disk": 0,
                "disk_io": 0,
                "processes": ml_config.defaults.procs,
                "max_cpu_proc": ml_config.defaults.maxCpuProc,
                "max_mem_proc": ml_config.defaults.maxMemProc,
                "net_in": 0,
                "net_out": 0,
                "swap": 0,
                "active_users": 0,
                "http_users": 0,
                "https_users": 0
            }

        val_raw = m.get('value', 0)
        val = float(val_raw) if val_raw is not None else 0.0
        
        m_type = str(m.get('metric_type', '')).lower()
        metadata = m.get('metadata')
        if not isinstance(metadata, dict):
            metadata = {}

        if m_type == 'cpu':
            grouped[time_key]['cpu'] = val
        elif m_type == 'memory':
            grouped[time_key]['memory'] = val
            grouped[time_key]['swap'] = float(metadata.get('swap', 0) or 0)
        elif m_type == 'disk':
            grouped[time_key]['disk'] += val
            grouped[time_key]['disk_io'] = float(metadata.get('io', 0) or 0)
        elif m_type == 'process_stats':
            grouped[time_key]['processes'] = val
            grouped[time_key]['max_cpu_proc'] = float(metadata.get('max_cpu', 0) or 0)
            grouped[time_key]['max_mem_proc'] = float(metadata.get('max_mem', 0) or 0)
        elif m_type == 'network_in':
            grouped[time_key]['net_in'] += val
        elif m_type == 'network_out':
            grouped[time_key]['net_out'] += val
        elif m_type in ['active_users', 'connections']:
            grouped[time_key]['active_users'] = max(grouped[time_key]['active_users'], val)
        elif m_type == 'http_users':
            grouped[time_key]['http_users'] = max(grouped[time_key]['http_users'], val)
        elif m_type == 'https_users':
            grouped[time_key]['https_users'] = max(grouped[time_key]['https_users'], val)

    sorted_keys = sorted(grouped.keys(), key=lambda x: grouped[x]['timestamp'])
    sorted_vals = [grouped[k] for k in sorted_keys]

    if not sorted_vals:
        return []

    # ─── Resampling & Interpolation to fixed 5-minute grid ───
    df = pd.DataFrame(sorted_vals)
    df['timestamp_dt'] = pd.to_datetime(df['timestamp'], unit='ms')
    df.set_index('timestamp_dt', inplace=True)
    
    # Resample to 5-minute frequency and interpolate gaps
    # This prevents "time compression" from downsampled metrics
    df = df.resample('5min').mean()
    df.interpolate(method='linear', inplace=True)
    df.ffill(inplace=True)
    df.bfill(inplace=True)
    
    # Re-calculate time components after resampling
    df['timestamp'] = df.index.view(np.int64) // 10**6
    df['hour'] = df.index.hour
    df['day_of_week'] = df.index.weekday

    # Apply Rolling Average and Volatility Smoothing
    if len(df) >= rolling_window:
        # Means
        df['cpu_mean'] = df['cpu'].rolling(window=rolling_window, min_periods=1).mean()
        df['memory_mean'] = df['memory'].rolling(window=rolling_window, min_periods=1).mean()
        
        # Volatility (Std Dev)
        df['cpu_std'] = df['cpu'].rolling(window=rolling_window, min_periods=1).std().fillna(0)
        df['memory_std'] = df['memory'].rolling(window=rolling_window, min_periods=1).std().fillna(0)
        
        # Rate of Change (ROC)
        df['cpu_roc'] = df['cpu'].pct_change().fillna(0).replace([np.inf, -np.inf], 0)
        df['memory_roc'] = df['memory'].pct_change().fillna(0).replace([np.inf, -np.inf], 0)

        # Interaction
        df['usage_intensity'] = (df['cpu'] / 100.0) * (df['memory'] / 100.0)

        # Map back
        df['cpu'] = df['cpu_mean']
        df['memory'] = df['memory_mean']
    
    sorted_vals = df.to_dict('records')

    results = []
    cpu_ts = DoubleExponentialSmoothing()
    mem_ts = DoubleExponentialSmoothing()
    net_in_ts = DoubleExponentialSmoothing()
    net_out_ts = DoubleExponentialSmoothing()
    http_ts = DoubleExponentialSmoothing()
    https_ts = DoubleExponentialSmoothing()

    for i, g in enumerate(sorted_vals):
        cpu = g.get('cpu', ml_config.defaults.cpu)
        memory = g.get('memory', ml_config.defaults.memory)
        disk = g.get('disk', ml_config.defaults.disk)
        procs = g.get('processes', ml_config.defaults.procs)
        max_cp = g.get('max_cpu_proc', ml_config.defaults.maxCpuProc)
        max_mp = g.get('max_mem_proc', ml_config.defaults.maxMemProc)
        net_in = g.get('net_in', ml_config.defaults.networkIn)
        net_out = g.get('net_out', ml_config.defaults.networkOut)
        swap = g.get('swap', ml_config.defaults.swap)
        disk_io = g.get('disk_io', ml_config.defaults.diskIo)
        active_users = g.get('active_users', 100) # Fallback 100 as in TS

        cpu_lag_1 = sorted_vals[i-1]['cpu'] if i > 0 else cpu
        cpu_lag_2 = sorted_vals[i-2]['cpu'] if i > 1 else cpu_lag_1
        mem_lag_1 = sorted_vals[i-1]['memory'] if i > 0 else memory
        mem_lag_2 = sorted_vals[i-2]['memory'] if i > 1 else mem_lag_1

        cpu_ts.update(cpu)
        mem_ts.update(memory)
        net_in_ts.update(net_in)
        net_out_ts.update(net_out)

        forecast_cpu = cpu
        forecast_mem = memory
        forecast_net_in = net_in
        forecast_net_out = net_out

        if i >= ml_config.data.minHistoryForForecast:
            forecast_cpu = max(0, min(100, cpu_ts.predict(ml_config.smoothing.forecastSteps)))
            forecast_mem = max(0, min(100, mem_ts.predict(ml_config.smoothing.forecastSteps)))
            forecast_net_in = max(0, net_in_ts.predict(ml_config.smoothing.forecastSteps))
            forecast_net_out = max(0, net_out_ts.predict(ml_config.smoothing.forecastSteps))
            
            http_ts.update(g.get('http_users', 0))
            https_ts.update(g.get('https_users', 0))
            forecast_http = max(0, http_ts.predict(ml_config.smoothing.forecastSteps))
            forecast_https = max(0, https_ts.predict(ml_config.smoothing.forecastSteps))
        else:
            forecast_http = g.get('http_users', 0)
            forecast_https = g.get('https_users', 0)

        cpu_diff = cpu - forecast_cpu
        hour_rad = (2 * np.pi * g['hour']) / 24
        day_rad = (2 * np.pi * g['day_of_week']) / 7
        hour_sin = np.sin(hour_rad)
        hour_cos = np.cos(hour_rad)

        # Dynamic Unit of Work - Prioritize Service Users (HTTP/HTTPS) if available
        service_users = g.get('http_users', 0) + g.get('https_users', 0)
        calc_users = service_users if service_users > 0 else active_users
        
        # ─── Refined Concurrent Users Capacity (Non-linear Logic) ───
        current_users = max(calc_users, 1)
        ram_total_gb = float(specs.get('ram_total_gb', 8))
        ram_usage_gb = ram_total_gb * (memory / 100)
        
        # Calculate real-time consumption per user with defensive minimums
        cpu_usage_per_user = max(cpu / current_users if current_users > 0 else ml_config.capacity.minCpuPerUser, ml_config.capacity.minCpuPerUser)
        ram_usage_per_user = max(ram_usage_gb / current_users if current_users > 0 else ml_config.capacity.ramPerUserGb, 0.01)

        # Efficiency & Stress Penalty: System overhead increases exponentially with load
        # We factor in Network as a primary driver for capacity degradation
        network_load = (net_in + net_out) / (ml_config.defaults.netDivisor * 100) # Load percentage relative to 100MB/s (divisor * 100)
        network_penalty = 1.0 + (network_load * 0.5) # Efficiency drops by up to 50% under heavy net load

        # Safe Headroom (80% rule)
        usable_cpu = max(80 - cpu, 0)
        usable_ram_gb = max((ram_total_gb * 0.8) - ram_usage_gb, 0)

        # Apply Penalty Factor to Capacity
        capacity_from_cpu = int(usable_cpu / (cpu_usage_per_user * network_penalty))
        capacity_from_ram = int(usable_ram_gb / (ram_usage_per_user * network_penalty))
        current_capacity = min(capacity_from_cpu, capacity_from_ram)

        # Future Capacity (using forecast values and current user consumption)
        future_free_cpu = max(80 - forecast_cpu, 0)
        future_ram_usage_gb = ram_total_gb * (forecast_mem / 100)
        future_free_ram_gb = max((ram_total_gb * 0.8) - future_ram_usage_gb, 0)
        
        # Future network factor
        future_net_load = (forecast_net_in + forecast_net_out) / (ml_config.defaults.netDivisor * 100)
        future_penalty = 1.0 + (future_net_load * 0.5)

        future_capacity_from_cpu = int(future_free_cpu / (cpu_usage_per_user * future_penalty))
        future_capacity_from_ram = int(future_free_ram_gb / (ram_usage_per_user * future_penalty))
        expected_capacity = min(future_capacity_from_cpu, future_capacity_from_ram)

        # Final constraints
        final_capacity = max(1, min(current_capacity, ml_config.capacity.absoluteMaxUsers))
        final_expected_capacity = max(1, min(expected_capacity, ml_config.capacity.absoluteMaxUsers))

        base_life = ml_config.longevity.baseLifeDays * 24
        penalty_multiplier = 1.0
        if (forecast_cpu > ml_config.longevity.criticalCpuThreshold or 
            forecast_mem > ml_config.longevity.criticalMemThreshold or 
            disk > ml_config.longevity.criticalDiskThreshold):
            # Penalty should be aggressive but not instantly zero out the forecast
            excess_cpu = max(0, forecast_cpu - ml_config.longevity.criticalCpuThreshold)
            excess_mem = max(0, forecast_mem - ml_config.longevity.criticalMemThreshold)
            # Use a milder power or log to avoid mathematical explosion
            penalty_multiplier = 1.0 + (ml_config.longevity.penaltyBase - 1.0) * max(excess_cpu, excess_mem) / 5.0

        stress = (1 + 
                 forecast_cpu * ml_config.longevity.stressCpuWeight + 
                 forecast_mem * ml_config.longevity.stressMemWeight + 
                 disk * ml_config.longevity.stressDiskWeight + 
                 procs * ml_config.longevity.stressProcsWeight + 
                 ((net_in + net_out) / ml_config.defaults.netDivisor) * ml_config.longevity.stressNetWeight)
        
        hours_to_failure = max(base_life / stress / penalty_multiplier, 0)

        system_insight = 'Stable'
        if i > 0:
            capacity_lag_1 = results[i-1]['capacity']
            hours_lag_1 = results[i-1]['hours_to_failure']
            if final_capacity < capacity_lag_1 and forecast_cpu > cpu:
                system_insight = 'Traffic Growth'
            elif final_capacity == capacity_lag_1 and hours_to_failure < hours_lag_1:
                system_insight = 'System Degradation'

        res = {
            **g,
            "cpu": cpu,
            "memory": memory,
            "disk": disk,
            "procs": procs,
            "max_cp": max_cp,
            "max_mp": max_mp,
            "net_in": net_in,
            "net_out": net_out,
            "swap": swap,
            "disk_io": disk_io,
            "forecast_cpu": forecast_cpu,
            "forecast_mem": forecast_mem,
            "forecast_net_in": forecast_net_in,
            "forecast_net_out": forecast_net_out,
            "cpu_lag_1": cpu_lag_1,
            "cpu_lag_2": cpu_lag_2,
            "mem_lag_1": mem_lag_1,
            "mem_lag_2": mem_lag_2,
            "cpu_diff": cpu_diff,
            "hour_sin": hour_sin,
            "hour_cos": np.cos(hour_rad),
            "capacity": final_capacity,
            "expected_capacity": final_expected_capacity,
            "system_insight": system_insight,
            "day_of_week_sin": np.sin(day_rad),
            "day_of_week_cos": np.cos(day_rad),
            "hours_to_failure": hours_to_failure,
            "active_users": active_users,
            "forecast_active_users": active_users,
            "http_users": g.get('http_users', 0),
            "https_users": g.get('https_users', 0),
            "forecast_http_users": forecast_http,
            "forecast_https_users": forecast_https,
            "cpu_std": g.get('cpu_std', 0),
            "mem_std": g.get('memory_std', 0),
            "usage_intensity": g.get('usage_intensity', 0),
            "cpu_roc": g.get('cpu_roc', 0),
            "mem_roc": g.get('memory_roc', 0)
        }
        results.append(res)

    # Active Users Forecast Flow
    if len(results) > ml_config.data.rollingAvgWindow:
        au_hist = [r['active_users'] for r in results]
        for i in range(len(results)):
            window = au_hist[:i+1]
            if len(window) >= ml_config.data.minHistoryForForecast:
                ts = DoubleExponentialSmoothing()
                ts.fit(window)
                results[i]['forecast_active_users'] = max(0, ts.predict(ml_config.smoothing.forecastSteps))
                
    return results

def create_sequences(data: List[Dict[str, Any]], window_size: int, specs: Dict[str, Any]) -> Tuple[np.ndarray, np.ndarray]:
    sequences = []
    targets = []
    cpu_cores = specs.get('cpu_cores', 4)
    ram_total_gb = specs.get('ram_total_gb', 8)

    for i in range(len(data) - window_size + 1):
        window = data[i : i + window_size]
        seq = []
        for d in window:
            seq.append([
                d.get('cpu', 0),
                d.get('memory', 0),
                d.get('disk', 0),
                d.get('procs', 0),
                d.get('max_cp', 0),
                d.get('max_mp', 0),
                d.get('net_in', 0),
                d.get('net_out', 0),
                d.get('forecast_cpu', 0),
                d.get('forecast_mem', 0),
                d.get('forecast_net_in', 0),
                d.get('forecast_net_out', 0),
                d.get('cpu_lag_1', 0),
                d.get('cpu_lag_2', 0),
                d.get('mem_lag_1', 0),
                d.get('mem_lag_2', 0),
                d.get('cpu_diff', 0),
                d.get('hour_sin', 0),
                d.get('hour_cos', 0),
                d.get('day_of_week_sin', 0),
                d.get('day_of_week_cos', 0),
                cpu_cores,
                ram_total_gb,
                d.get('swap', 0),
                d.get('disk_io', 0),
                d.get('active_users', 0),
                d.get('forecast_active_users', 0),
                d.get('http_users', 0),
                d.get('forecast_http_users', 0),
                d.get('https_users', 0),
                d.get('forecast_https_users', 0),
                d.get('cpu_std', 0),
                d.get('mem_std', 0),
                d.get('usage_intensity', 0),
                d.get('cpu_roc', 0),
                d.get('mem_roc', 0)
            ])
        sequences.append(seq)
        targets.append([data[i + window_size - 1]['hours_to_failure']])
    
    return np.array(sequences), np.array(targets)
