// netlify/edge-functions/block-direct.js
export default async (request, context) => {
  const url = new URL(request.url);
  const dest = request.headers.get("sec-fetch-dest");
  const referer = request.headers.get("referer");
  
  const send404 = () => new Response("404 Not Found", { 
    status: 404, 
    headers: { "Content-Type": "text/plain" } 
  });

  // 1. Allow PWA installs
  if (url.searchParams.get("mode") === "standalone") {
    return context.next();
  }

  // 2. Block direct URL visits
  if (dest === "document") {
    return send404();
  }

  // 3. Iframe Security Checks
  if (dest === "iframe") {
    // If we can't see who is embedding us, block it automatically.
    if (!referer) {
      return send404();
    }
    
    try {
      const host = new URL(referer).hostname;
      const allowedHosts =[
        "localhost", 
        "127.0.0.1", 
        "aschenteaos.netlify.app", 
        url.hostname
      ];
      
      if (!allowedHosts.includes(host)) {
        return send404();
      }
    } catch (err) {
      return send404();
    }
  }
  
  // Pass through if all checks succeed
  return context.next();
};