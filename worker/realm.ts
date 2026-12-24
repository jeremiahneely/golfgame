// The game at its new address. It serves the same files, and passes /api on to veeter-golf,
// which still holds the rooms, the leaderboard and the voice relay key.
export default {
  fetch: (request, env): Promise<Response> => env.GAME.fetch(request),
} satisfies ExportedHandler<{ GAME: Fetcher }>;
