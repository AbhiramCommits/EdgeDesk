/** Local only: lets `pnpm compare` reach Workers AI through the same binding the app uses. */
export default {
  async fetch(request: Request, env: { AI: Ai }): Promise<Response> {
    const { model, input } = (await request.json()) as {
      model: keyof AiModels;
      input: Record<string, unknown>;
    };
    try {
      return Response.json(await env.AI.run(model, input as never));
    } catch (error) {
      return new Response(String(error), { status: 502 });
    }
  },
};
