import http from "k6/http";
import { check, fail } from "k6";

const BASE_URL = "http://localhost:3333";

// Each read or write iteration has two requests: 4:1 iterations gives 80:20 requests.
export const options = {
  scenarios: {
    read: {
      executor: "ramping-arrival-rate",
      exec: "read",
      timeUnit: "1s",
      startRate: 50,
      preAllocatedVUs: 10000,
      maxVUs: 10000,
      stages: [
        { duration: "25s", target: 300 },
        { duration: "2s", target: 500 },
        { duration: "45s", target: 500 },
        { duration: "2s", target: 700 },
        { duration: "45s", target: 700 },
        { duration: "2s", target: 1000 },
        { duration: "45s", target: 1000 },
      ],
    },
    write: {
      executor: "ramping-arrival-rate",
      exec: "write",
      timeUnit: "1s",
      startRate: 10,
      preAllocatedVUs: 2000,
      maxVUs: 2000,
      stages: [
        { duration: "25s", target: 60 },
        { duration: "2s", target: 100 },
        { duration: "45s", target: 100 },
        { duration: "2s", target: 140 },
        { duration: "45s", target: 140 },
        { duration: "2s", target: 200 },
        { duration: "45s", target: 200 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<150", "p(99)<300"],
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"],
  },
};

function json(response) {
  try {
    return response.json();
  } catch (_) {
    return null;
  }
}

function validId(id) {
  return Number.isInteger(id) && id > 0;
}

function params(name, token) {
  return {
    redirects: 0,
    headers: token
      ? { "Content-Type": "application/json", Authorization: `Token ${token}` }
      : { "Content-Type": "application/json" },
    tags: { name },
  };
}

function randomInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

export function setup() {
  const username = `capacity_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  const password = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const credentials = JSON.stringify({ username, password });

  const registration = http.post(`${BASE_URL}/api/users`, credentials, params("POST /api/users"));
  const registered = json(registration);
  if (
    !check(registration, {
      "register status is 201": (r) => r.status === 201,
      "register has user id and username": () =>
        validId(registered?.id) && registered.username === username,
    })
  )
    fail("registration failed");

  const login = http.post(
    `${BASE_URL}/api/users/token/login`,
    credentials,
    params("POST /api/users/token/login"),
  );
  const loggedIn = json(login);
  if (
    !check(login, {
      "login status is 200": (r) => r.status === 200,
      "login has token": () => typeof loggedIn?.token === "string" && loggedIn.token.length > 0,
    })
  )
    fail("login failed");

  return { token: loggedIn.token };
}

export function read({ token }) {
  const quotes = http.get(`${BASE_URL}/api/quotes`, params("GET /api/quotes"));
  const quoteBody = json(quotes);
  check(quotes, {
    "quotes status is 200": (r) => r.status === 200,
    "quotes has nonempty array": () =>
      Array.isArray(quoteBody?.quotes) && quoteBody.quotes.length > 0,
  });

  const ratings = http.get(`${BASE_URL}/api/ratings`, params("GET /api/ratings", token));
  const ratingBody = json(ratings);
  check(ratings, {
    "ratings status is 200": (r) => r.status === 200,
    "ratings has array": () => Array.isArray(ratingBody?.ratings),
  });
}

function readPizzaId(token) {
  const pizza = http.post(
    `${BASE_URL}/api/pizza`,
    JSON.stringify({
      maxCaloriesPerSlice: randomInt(400, 1200),
      mustBeVegetarian: Math.random() < 0.5,
      minNumberOfToppings: 2,
      maxNumberOfToppings: randomInt(2, 6),
    }),
    params("POST /api/pizza", token),
  );
  const pizzaBody = json(pizza);
  if (
    !check(pizza, {
      "pizza status is 200": (r) => r.status === 200,
      "pizza has id": () => validId(pizzaBody?.pizza?.id),
    })
  )
    return null;

  const pizzaId = pizzaBody.pizza.id;
  return pizzaId;
}

function writeRating(token, pizzaId) {
  const stars = randomInt(1, 5);
  const rating = http.post(
    `${BASE_URL}/api/ratings`,
    JSON.stringify({
      pizza_id: pizzaId,
      stars,
    }),
    params("POST /api/ratings", token),
  );
  const ratingBody = json(rating);
  check(rating, {
    "rating status is 201": (r) => r.status === 201,
    "rating matches pizza and stars": () =>
      validId(ratingBody?.id) && ratingBody.pizza_id === pizzaId && ratingBody.stars === stars,
  });
}

export function write({ token }) {
  const pizzaId = readPizzaId(token);
  if (pizzaId === null) {
    return;
  }
  writeRating(token, pizzaId);
}
