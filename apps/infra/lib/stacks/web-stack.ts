import * as path from "node:path";
import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecs from "aws-cdk-lib/aws-ecs";
import { DockerImageAsset, Platform } from "aws-cdk-lib/aws-ecr-assets";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import type { Construct } from "constructs";
import type { EnvironmentConfig } from "../../config/types";

export interface WebStackProps extends cdk.StackProps {
  readonly config: EnvironmentConfig;
}

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");

export class WebStack extends cdk.Stack {
  public readonly loadBalancer: elbv2.ApplicationLoadBalancer;

  constructor(scope: Construct, id: string, props: WebStackProps) {
    super(scope, id, props);
    const { config } = props;

    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: config.maxAzs,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: "isolated",
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
          cidrMask: 24,
        },
      ],
    });

    vpc.addGatewayEndpoint("S3Endpoint", {
      service: ec2.GatewayVpcEndpointAwsService.S3,
    });

    const interfaceEndpoints: Array<
      readonly [string, ec2.InterfaceVpcEndpointAwsService]
    > = [
      ["EcrApiEndpoint", ec2.InterfaceVpcEndpointAwsService.ECR],
      ["EcrDkrEndpoint", ec2.InterfaceVpcEndpointAwsService.ECR_DOCKER],
      ["LogsEndpoint", ec2.InterfaceVpcEndpointAwsService.CLOUDWATCH_LOGS],
      // Required for ECS Exec + SSM port-forwarding (in isolated subnets).
      ["SsmMessagesEndpoint", ec2.InterfaceVpcEndpointAwsService.SSM_MESSAGES],
    ];
    if (config.enableDevBastion) {
      interfaceEndpoints.push(
        ["SsmEndpoint", ec2.InterfaceVpcEndpointAwsService.SSM],
        [
          "Ec2MessagesEndpoint",
          ec2.InterfaceVpcEndpointAwsService.EC2_MESSAGES,
        ],
      );
    }
    for (const [endpointId, service] of interfaceEndpoints) {
      vpc.addInterfaceEndpoint(endpointId, {
        service,
        privateDnsEnabled: true,
      });
    }

    const webImage = new DockerImageAsset(this, "WebImage", {
      directory: REPO_ROOT,
      file: "apps/web/Dockerfile",
      platform: Platform.LINUX_AMD64,
      exclude: [
        ".git",
        "node_modules",
        "**/node_modules",
        "**/dist",
        "**/cdk.out",
        "apps/infra",
      ],
    });

    const cluster = new ecs.Cluster(this, "Cluster", {
      vpc,
      containerInsightsV2: ecs.ContainerInsights.ENABLED,
    });

    const logGroup = new logs.LogGroup(this, "WebLogs", {
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const taskDefinition = new ecs.FargateTaskDefinition(this, "WebTask", {
      cpu: config.cpu,
      memoryLimitMiB: config.memoryLimitMiB,
      runtimePlatform: {
        cpuArchitecture: ecs.CpuArchitecture.X86_64,
        operatingSystemFamily: ecs.OperatingSystemFamily.LINUX,
      },
    });

    taskDefinition.addContainer("web", {
      image: ecs.ContainerImage.fromDockerImageAsset(webImage),
      essential: true,
      portMappings: [{ containerPort: 8080, protocol: ecs.Protocol.TCP }],
      logging: ecs.LogDrivers.awsLogs({
        logGroup,
        streamPrefix: "web",
      }),
      readonlyRootFilesystem: false,
    });

    const serviceSg = new ec2.SecurityGroup(this, "ServiceSg", {
      vpc,
      allowAllOutbound: true,
      description: "Fargate service SG for SPA",
    });

    const service = new ecs.FargateService(this, "WebService", {
      cluster,
      taskDefinition,
      desiredCount: config.desiredCount,
      securityGroups: [serviceSg],
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      assignPublicIp: false,
      circuitBreaker: { rollback: true },
      minHealthyPercent: 50,
      maxHealthyPercent: 200,
      enableExecuteCommand: true,
    });

    const albSg = new ec2.SecurityGroup(this, "AlbSg", {
      vpc,
      allowAllOutbound: true,
      description: "Internal ALB SG",
    });
    albSg.addIngressRule(
      ec2.Peer.ipv4(vpc.vpcCidrBlock),
      ec2.Port.tcp(80),
      "HTTP from within the VPC",
    );

    const alb = new elbv2.ApplicationLoadBalancer(this, "Alb", {
      vpc,
      internetFacing: false,
      securityGroup: albSg,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
    });

    const listener = alb.addListener("HttpListener", {
      port: 80,
      protocol: elbv2.ApplicationProtocol.HTTP,
      open: false,
    });

    listener.addTargets("WebTargets", {
      port: 8080,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [service],
      healthCheck: {
        path: "/healthz",
        healthyHttpCodes: "200",
        interval: cdk.Duration.seconds(15),
        timeout: cdk.Duration.seconds(5),
        healthyThresholdCount: 2,
        unhealthyThresholdCount: 3,
      },
      deregistrationDelay: cdk.Duration.seconds(15),
    });

    serviceSg.addIngressRule(
      albSg,
      ec2.Port.tcp(8080),
      "ALB to Fargate task",
    );

    this.loadBalancer = alb;

    new cdk.CfnOutput(this, "AlbDnsName", {
      value: alb.loadBalancerDnsName,
      description: "Internal ALB DNS — reachable from within the VPC",
    });
    new cdk.CfnOutput(this, "VpcId", { value: vpc.vpcId });

    if (config.enableDevBastion) {
      const bastionSg = new ec2.SecurityGroup(this, "DevBastionSg", {
        vpc,
        allowAllOutbound: true,
        description: "Dev bastion - outbound only (reached via SSM)",
      });

      const bastion = new ec2.Instance(this, "DevBastion", {
        vpc,
        vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
        instanceType: ec2.InstanceType.of(
          ec2.InstanceClass.T3,
          ec2.InstanceSize.NANO,
        ),
        machineImage: ec2.MachineImage.latestAmazonLinux2023(),
        securityGroup: bastionSg,
        ssmSessionPermissions: true,
        requireImdsv2: true,
      });
      bastion.role.addManagedPolicy(
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "AmazonSSMManagedInstanceCore",
        ),
      );

      new cdk.CfnOutput(this, "DevBastionInstanceId", {
        value: bastion.instanceId,
        description:
          "Use as --target for `aws ssm start-session` to port-forward to the internal ALB.",
      });
    }
  }
}
