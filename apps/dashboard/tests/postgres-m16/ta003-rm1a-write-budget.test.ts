import {test} from 'node:test';
import {readFileSync,readdirSync} from 'node:fs';
import {l14Cluster} from '../helpers/m16-l14-fixtures';
import {rm1aMigration} from '../helpers/ta003-rm1a-differential';
import {producerCorpus,rm1aWriteProfiles,prepareRm1aWrite,runRm1aWrite} from '../helpers/ta003-rm1a-write-scenarios';
import {installRm1aAllocationProbe,assertRm1aAllocationBudget} from '../helpers/ta003-rm1a-allocation-budget';
const dir=new URL('../../../../supabase/migrations/',import.meta.url);
test('DEC-ALLOCATOR: existing discovery and human RPC fixtures stay at most 1000 allocations per transaction',{timeout:600_000},async t=>{
 const c=await l14Cluster(m=>t.diagnostic(m),{horizon:'M17S7B'});t.after(()=>c.stop());
 for(const f of readdirSync(dir).filter(n=>/^\d{14}_.*\.sql$/.test(n)&&n>'20261019130000_m17_s7b_passport_risk_overlay_v1.sql'&&n<=rm1aMigration).sort())await c.owner(readFileSync(new URL(f,dir),'utf8'));
 await installRm1aAllocationProbe(c);const corpus=await producerCorpus();
 for(const profile of rm1aWriteProfiles){const label='product_guard_'+profile.name,scenario=await prepareRm1aWrite(c,corpus,profile,label);await runRm1aWrite(c,scenario,label);}
 const report=await assertRm1aAllocationBudget(c,'rm1a-product-allocation-budget.json');t.diagnostic(JSON.stringify(report));
});
