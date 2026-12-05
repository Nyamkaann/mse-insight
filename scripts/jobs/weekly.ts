/** Долоо хоног бүр: бодлогын хүү, инфляци, хадгаламжийн хүү */
import { createHttpClient } from '../lib/http';
import { main } from '../lib/run-job';
import { taskDepositRate, taskInflation, taskPolicyRate } from './tasks';

const http = createHttpClient();
await main('weekly', {
  policyRate: () => taskPolicyRate(http),
  inflation: () => taskInflation(http),
  depositRate: () => taskDepositRate(http),
});
