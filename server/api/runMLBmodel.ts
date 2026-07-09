export default defineEventHandler(async (event) => {
  try {
    console.log('🚀 Starting MLB model workflow...');
    
    // Step 1: Get MLB Daily Matchups
    console.log('📊 Fetching MLB daily matchups...');
    await $fetch('/api/getMLBDailyMatchUps', {
      method: 'GET',
      baseURL: useRuntimeConfig().public.apiBase
    });
    
    // Step 2: Get MLB Stats
    console.log('📈 Fetching MLB stats...');
    await $fetch('/api/getMLBStats', {
      method: 'GET',
      baseURL: useRuntimeConfig().public.apiBase
    });
    
    // Step 3: Get MLB Recent Performance
    console.log('🏆 Fetching MLB recent performance...');
    await $fetch('/api/getMLBRecentPerformance', {
      method: 'GET',
      baseURL: useRuntimeConfig().public.apiBase
    });

    // Step 4: Compute bullpen availability (must run after recentTeamPerformance
    // because it updates rows on that same table).
    console.log('🛟 Computing bullpen availability...');
    await $fetch('/api/getBullpenAvailability', {
      method: 'GET',
      baseURL: useRuntimeConfig().public.apiBase
    });

    // Step 5: Fetch Vegas moneylines (needed by the Monte Carlo simulation's
    // market blending step below; independent of the n8n webhook's own odds fetch).
    console.log('💰 Fetching Vegas lines...');
    await $fetch('/api/getVegasLines', {
      method: 'GET',
      baseURL: useRuntimeConfig().public.apiBase
    });

    // Step 6: Run the local Monte Carlo simulation and trigger the external
    // ML model in parallel — neither depends on the other's output, both only
    // need the data collected in steps 1-5.
    console.log('🎲 Running Monte Carlo simulation + triggering external ML model...');
    const [simulationResult, modelResult] = await Promise.all([
      $fetch('/api/runMonteCarloSimulation', {
        method: 'GET',
        baseURL: useRuntimeConfig().public.apiBase
      }),
      $fetch('https://johnkomarnicki.app.n8n.cloud/webhook/f01b7703-b14c-4e3e-b75d-e12f8ba81e13', {
        method: 'GET',
      }),
    ]);

    console.log('✅ MLB model workflow completed successfully');

    return {
      success: true,
      message: 'MLB model workflow completed successfully',
      timestamp: new Date().toISOString(),
      modelResult,
      simulationResult
    };
    
  } catch (error) {
    console.error('❌ MLB model workflow failed:', error);
    
    throw createError({
      statusCode: 500,
      statusMessage: 'MLB model workflow failed',
      data: { error: error.message }
    });
  }
});