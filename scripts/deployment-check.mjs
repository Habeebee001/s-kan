// Explicit one-deployment opt-in only; normal builds never consume provider credits.
if(process.env.SOKAN_PROVIDER_SMOKE==='true')await import('./check-provider-connections.mjs');
if(['queue','status','diagnose'].includes(process.env.SOKAN_PILOT_ACTION))await import('./check-owner-pilot.mjs');
