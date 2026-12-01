import { Client, Connection } from '@temporalio/client';
import { randomUUID } from 'crypto';
import { config } from '../utils/config';
import { logger } from '../utils/logger';
import { OrchestratedHotel } from '../utils/types';
import { hotelOrchestrationWorkflow } from './workflows/hotelOrchestrationWorkflow';

export interface TemporalOrchestrator {
  orchestrateHotels(city: string): Promise<OrchestratedHotel[]>;
  checkHealth(): Promise<void>;
  close(): Promise<void>;
}

export class TemporalClientService implements TemporalOrchestrator {
  private connection: Connection | null = null;
  private client: Client | null = null;
  private connectingPromise: Promise<Client> | null = null;

  private async getClient(): Promise<Client> {
    if (this.client) {
      return this.client;
    }

    if (this.connectingPromise) {
      return this.connectingPromise;
    }

    this.connectingPromise = (async () => {
      try {
        const connection = await Connection.connect({
          address: config.temporalAddress,
        });
        this.connection = connection;
        this.client = new Client({
          connection,
          namespace: config.temporalNamespace,
        });
        logger.info(
          { address: config.temporalAddress, namespace: config.temporalNamespace },
          'Temporal client connected',
        );
        return this.client;
      } finally {
        this.connectingPromise = null;
      }
    })();

    return this.connectingPromise;
  }

  public async orchestrateHotels(city: string): Promise<OrchestratedHotel[]> {
    const client = await this.getClient();
    const normalizedCity = city.trim().toLowerCase();
    const workflowId = `hotel-orchestration-${normalizedCity}-${randomUUID()}`;

    logger.info(
      { city: normalizedCity, workflowId, taskQueue: config.temporalTaskQueue },
      'Executing Temporal hotel orchestration workflow',
    );

    const result = await client.workflow.execute(hotelOrchestrationWorkflow, {
      taskQueue: config.temporalTaskQueue,
      workflowId,
      args: [normalizedCity],
    });

    return result;
  }

  public async checkHealth(): Promise<void> {
    const client = await this.getClient();
    await client.connection.workflowService.getSystemInfo({});
  }

  public async close(): Promise<void> {
    if (this.connection) {
      await this.connection.close();
      this.connection = null;
      this.client = null;
    }
  }
}
