import { describe, expect, test } from "vitest";
import * as cdk from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { WebStack } from "../lib/stacks/web-stack";

function synthesize(): Template {
  const app = new cdk.App();
  const stack = new WebStack(app, "TestStack", {
    env: { account: "123456789012", region: "us-east-1" },
    config: {
      env: { account: "123456789012", region: "us-east-1" },
      stackName: "test",
      maxAzs: 2,
      desiredCount: 2,
      cpu: 256,
      memoryLimitMiB: 512,
      enableDevBastion: false,
    },
  });
  return Template.fromStack(stack);
}

describe("WebStack", () => {
  test("ALB is internal (not internet-facing)", () => {
    const template = synthesize();
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::LoadBalancer", {
      Scheme: "internal",
      Type: "application",
    });
  });

  test("VPC has no NAT gateways", () => {
    const template = synthesize();
    template.resourceCountIs("AWS::EC2::NatGateway", 0);
  });

  test("VPC has required interface endpoints for isolated Fargate", () => {
    const template = synthesize();
    const endpoints = template.findResources("AWS::EC2::VPCEndpoint");
    const services = Object.values(endpoints).map(
      (r) => (r.Properties as { ServiceName: unknown }).ServiceName,
    );
    expect(
      services.some((s) => JSON.stringify(s).includes("ecr.api")),
    ).toBe(true);
    expect(
      services.some((s) => JSON.stringify(s).includes("ecr.dkr")),
    ).toBe(true);
    expect(services.some((s) => JSON.stringify(s).includes("logs"))).toBe(true);
    expect(services.some((s) => JSON.stringify(s).includes("s3"))).toBe(true);
  });

  test("Fargate task runs in isolated subnets with no public IP", () => {
    const template = synthesize();
    template.hasResourceProperties("AWS::ECS::Service", {
      LaunchType: "FARGATE",
      NetworkConfiguration: {
        AwsvpcConfiguration: Match.objectLike({
          AssignPublicIp: "DISABLED",
        }),
      },
    });
  });

  test("Target group health checks the nginx /healthz endpoint", () => {
    const template = synthesize();
    template.hasResourceProperties("AWS::ElasticLoadBalancingV2::TargetGroup", {
      HealthCheckPath: "/healthz",
      Port: 8080,
      Protocol: "HTTP",
    });
  });
});
