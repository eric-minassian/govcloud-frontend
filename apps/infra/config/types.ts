export interface EnvironmentConfig {
  readonly env: {
    readonly account: string;
    readonly region: string;
  };
  readonly stackName: string;
  readonly maxAzs: number;
  readonly desiredCount: number;
  readonly cpu: number;
  readonly memoryLimitMiB: number;
  /**
   * When true, provisions a tiny SSM-managed EC2 instance in the VPC so developers
   * can reach the internal ALB via `aws ssm start-session` port forwarding.
   * Adds the SSM + EC2 Messages interface endpoints required for the agent.
   */
  readonly enableDevBastion: boolean;
}
