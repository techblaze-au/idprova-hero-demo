// src/agents/procurementAgent.ts

import { Verifier, VerifyRequest, VerifyResult } from '../idprova/verifier';

let StateGraph: any = undefined;
try {
  StateGraph = require('@langchain/langgraph').StateGraph;
} catch (e) {
  StateGraph = undefined;
}

export type ProcurementDeps = {
  verifier: Verifier;
  credentialCompact: string;
};

interface AgentState {
  amount: number;
  result?: string;
}

async function placeOrderGuard(deps: ProcurementDeps, amount: number): Promise<string> {
  const req: VerifyRequest = {
    credentialCompact: deps.credentialCompact,
    requestedScope: 'northwind:orders:order:create',
    amount: amount
  };
  
  const res: VerifyResult = deps.verifier.verify(req);
  if (res.allowed) {
    return `✔ Verified & placed order for $${amount}`;
  } else {
    return `✗ Denied: ${res.reason}`;
  }
}

export async function runProcurement(deps: ProcurementDeps, amount: number): Promise<string> {
  // Guard logic explicitly placed here to guarantee execution regardless of LangGraph presence
  const resultString = await placeOrderGuard(deps, amount);

  if (StateGraph) {
    try {
      const initialChannel = { value: null, reducer: (_: string, cur: string) => cur };
      const graphState = {
        amount: initialChannel,
        result: initialChannel,
      };
      
      const graph = new StateGraph(graphState)
        .addNode("place_order", async (state: any) => {
          return { result: resultString };
        })
        .addEdge("__start__", "place_order")
        .compile();
        
      const finalState = await graph.invoke({ amount });
      return finalState.result;
    } catch (e) {
      // Fallback if graph assembly fails at runtime
      return resultString;
    }
  }
  
  // Fallback if @langchain/langgraph is not installed
  return resultString;
}
