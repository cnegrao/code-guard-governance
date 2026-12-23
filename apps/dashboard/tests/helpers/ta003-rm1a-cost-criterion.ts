// Test/diagnostic policy only. Does not execute a write workload.
export function rm1aCostCriterion(profile:string,baseline_ms:number,current_ms:number){
 if(!Number.isFinite(baseline_ms)||baseline_ms<=0||!Number.isFinite(current_ms)||current_ms<0)throw new TypeError('Finite non-negative timings and positive baseline required');
 const increase_ms=current_ms-baseline_ms,increase_percent=100*(current_ms/baseline_ms-1);
 const limit_ms=profile==='human_decision'?50:Math.max(baseline_ms*0.10,250);
 return {profile,baseline_ms,current_ms,increase_ms,increase_percent,limit_ms,
  criterion:profile==='human_decision'?'<=+50 ms':'<=+10% OR <=+250 ms (larger ceiling)',passed:increase_ms<=limit_ms};
}
