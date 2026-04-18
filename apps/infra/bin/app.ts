#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { WebStack } from "../lib/stacks/web-stack";
import { devConfig } from "../config/dev";

const app = new cdk.App();

new WebStack(app, "GovCloudFrontend", {
  env: devConfig.env,
  stackName: devConfig.stackName,
  config: devConfig,
  description: "React SPA on ECS Fargate + internal ALB (GovCloud-compatible)",
});

cdk.Tags.of(app).add("project", "govcloud-frontend");
cdk.Tags.of(app).add("managed-by", "cdk");
