// 03G.18B isolated rollback fixture. No external resources, credentials or institutional data.
const version = "candidate-v2";
export default {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    const headers = {"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-LCM-Sandbox-Version":version};
    if (request.method !== "GET") return new Response(JSON.stringify({error:"method_not_allowed"}), {status:405,headers:{...headers,Allow:"GET"}});
    if (path !== "/" && path !== "/health") return new Response(JSON.stringify({error:"not_found"}), {status:404,headers});
    return new Response(JSON.stringify({environment:"synthetic-release-sandbox",version,content:"FICTITIOUS_ONLY",production:false}), {status:200,headers});
  }
};
