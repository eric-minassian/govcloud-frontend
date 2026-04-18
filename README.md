# govcloud-frontend

Monorepo for a React SPA deployed on an AWS architecture that is compatible with AWS GovCloud (US). Targets `us-east-1` for now, but the stack uses only services available in GovCloud (no CloudFront, no Route53 ALIAS→CloudFront).

## Architecture

```
Client → Internal ALB (HTTP :80) → ECS Fargate (nginx serving static SPA)
                                       │
                                       ├── ECR (image pulled via VPC Interface Endpoint)
                                       └── CloudWatch Logs (via VPC Interface Endpoint)
```

- **Internal ALB**: reachable from within the VPC (e.g. via VPN, Direct Connect, or bastion). No public exposure.
- **Isolated private subnets**: no NAT Gateway, no internet. Fargate pulls images through VPC Interface Endpoints.
- **No CloudFront**: GovCloud does not support CloudFront. ALB is the edge.
- **No Route53 public hosted zone required**: use the ALB DNS name or a private hosted zone.

## Layout

```
apps/
  web/    — React + Vite SPA (Docker image = nginx + static assets)
  infra/  — AWS CDK (TypeScript)
packages/ — reserved for shared code
```

## Prereqs

- Node 20+
- pnpm 9+
- Docker (for `cdk deploy` to build the SPA image asset)
- AWS credentials with permission to bootstrap + deploy in the target account/region

## Common commands

```bash
pnpm install
pnpm typecheck

# Web
pnpm web:dev

# Infra (from the account you want to deploy to)
pnpm --filter @govcloud-frontend/infra cdk bootstrap
pnpm infra:synth
pnpm infra:diff
pnpm infra:deploy
```

## GovCloud notes

To deploy to `us-gov-west-1` or `us-gov-east-1`, change the region in `apps/infra/config/*.ts` and bootstrap the target partition. All constructs used (VPC, Interface Endpoints for `ecr.api`/`ecr.dkr`/`logs`, S3 Gateway Endpoint, ECS Fargate, ALB, ECR) are available in the `aws-us-gov` partition.
