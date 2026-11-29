import {
  AgentCoreApplication,
  type AgentCoreApplicationProps,
} from '@aws/agentcore-cdk';
import { Stack, type StackProps } from 'aws-cdk-lib';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { Construct } from 'constructs';

export interface AgentCoreStackProps extends StackProps {
  application: AgentCoreApplicationProps;
}

export class AgentCoreStack extends Stack {
  public readonly application: AgentCoreApplication;

  constructor(scope: Construct, id: string, props: AgentCoreStackProps) {
    super(scope, id, props);

    this.application = new AgentCoreApplication(
      this,
      'Application',
      props.application,
    );

    const openRouterSecret = secretsmanager.Secret.fromSecretCompleteArn(
      this,
      'OpenRouterSecret',
      'arn:aws:secretsmanager:ap-southeast-2:036419372951:secret:setuhaul/openrouter-ldKXcD',
    );

    const agent = this.application.runtime('agent');

    agent.grantRead(openRouterSecret);
    agent.addEnvironmentVariable(
      'OPENROUTER_SECRET_ARN',
      openRouterSecret.secretArn,
    );
    agent.addEnvironmentVariable('AWS_REGION', 'ap-southeast-2');
  }
}
