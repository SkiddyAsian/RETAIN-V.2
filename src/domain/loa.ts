import { commissionFromPercent, round2, splitAdvance, thriveRate, type CompSelection } from "./thrive";

export const LOA_ADVANCE_PERCENT = 75;

export type LoaDealPay = {
  agentRate: number | null;
  leaderRate: number | null;
  agentCommission: number | null;
  agentAdvance: number | null;
  agentBackend: number | null;
  overridePercent: number | null;
  overrideAmount: number | null;
  overrideAdvance: number | null;
  levelSpread: number | null;
  rateNote: string;
};

/** Level numbers are labels. Dollar override uses the board rate gap, not level minus level. */
export function loaDealPay(input: {
  annualPremium: number;
  carrier: string;
  product: string;
  agent: CompSelection;
  leader: CompSelection;
  advancePercent?: number;
}): LoaDealPay {
  const advancePercent = input.advancePercent && input.advancePercent > 0 ? input.advancePercent : LOA_ADVANCE_PERCENT;
  const agentRate = thriveRate({ division: "loa", level: input.agent.level }, input.carrier, input.product)?.percent ?? null;
  const leaderRate = thriveRate(input.leader, input.carrier, input.product)?.percent ?? null;
  const agentLevel = Number(input.agent.level);
  const leaderLevel = Number(input.leader.level);
  const levelSpread = Number.isFinite(agentLevel) && Number.isFinite(leaderLevel) ? leaderLevel - agentLevel : null;
  if (agentRate == null) {
    return {
      agentRate: null,
      leaderRate,
      agentCommission: null,
      agentAdvance: null,
      agentBackend: null,
      overridePercent: null,
      overrideAmount: null,
      overrideAdvance: null,
      levelSpread,
      rateNote: "No LOA board rate for this carrier and product.",
    };
  }
  const agentCommission = commissionFromPercent(input.annualPremium, agentRate);
  const split = splitAdvance(agentCommission, advancePercent);
  if (leaderRate == null) {
    return {
      agentRate,
      leaderRate: null,
      agentCommission,
      agentAdvance: split.advance,
      agentBackend: split.backend,
      overridePercent: null,
      overrideAmount: null,
      overrideAdvance: null,
      levelSpread,
      rateNote: "Leader board rate is missing, so override is not calculated.",
    };
  }
  const overridePercent = round2(Math.max(0, leaderRate - agentRate));
  const overrideAmount = commissionFromPercent(input.annualPremium, overridePercent);
  return {
    agentRate,
    leaderRate,
    agentCommission,
    agentAdvance: split.advance,
    agentBackend: split.backend,
    overridePercent,
    overrideAmount,
    overrideAdvance: splitAdvance(overrideAmount, advancePercent).advance,
    levelSpread,
    rateNote: "Override is the leader board rate minus the LOA board rate, times annual premium.",
  };
}
