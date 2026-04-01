import Device from '#models/device'

export interface DockerContainer {
  id: string
  name: string
  image: string
  state: string // 'running', 'exited', 'paused', etc
  status: string // 'Up 3 days', 'Exited (0) 2 hours ago'
  cpu_percent: number | null
  memory_usage: string | null
  memory_percent: number | null
  network_rx: number | null
  network_tx: number | null
  created_at: string | null
  ports: string | null
  internal_ip: string | null
  subnet: string | null
  gateway: string | null
}

export interface IDockerProvider {
  /** Check if this provider supports the given device */
  supports(device: Device): boolean

  /** Fetch a list of all containers with their real-time metrics */
  getMetrics(device: Device): Promise<DockerContainer[]>

  /** Start a container by its ID */
  startContainer(device: Device, containerId: string): Promise<boolean>

  /** Stop a container by its ID */
  stopContainer(device: Device, containerId: string): Promise<boolean>

  /** Restart a container by its ID */
  restartContainer(device: Device, containerId: string): Promise<boolean>

  /** Get logs for a specific container */
  getLogs(device: Device, containerId: string): Promise<string>

  /** Check if Docker is installed and running on the target device */
  checkDockerPresence(device: Device): Promise<boolean>
}
