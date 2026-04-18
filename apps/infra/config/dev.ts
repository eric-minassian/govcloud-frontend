import type { EnvironmentConfig } from "./types";

const account = process.env["CDK_DEFAULT_ACCOUNT"];
const region = process.env["CDK_DEFAULT_REGION"] ?? "us-east-1";

if (!account) {
  throw new Error(
    "CDK_DEFAULT_ACCOUNT is not set. Run via `cdk` or export AWS credentials.",
  );
}

export const devConfig: EnvironmentConfig = {
  env: { account, region },
  stackName: "govcloud-frontend-dev",
  maxAzs: 2,
  desiredCount: 2,
  cpu: 256,
  memoryLimitMiB: 512,
  enableDevBastion: true,
};
