import http from "k6/http";
import { check } from "k6";

export default function () {
  const response = http.get("http://localhost:3333/api/quotes", { redirects: 0 });
  let body;
  try {
    body = response.json();
  } catch (_) {
    body = null;
  }
  check(response, {
    "quotes status is 200": (r) => r.status === 200,
    "quotes is a nonempty array": () => Array.isArray(body?.quotes) && body.quotes.length > 0,
  });
}
