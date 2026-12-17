const API_BASE = "https://v3.football.api-sports.io";
const TIMEZONE = "Africa/Lagos";

const FINISHED_STATUSES = [
  "FT", "AET", "PEN", "AWD", "WO"
];

const UPCOMING_STATUSES = [
  "NS", "TBD", "PST"
];

function getNigeriaDate(offset = 0) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = {};

  parts.forEach(part => {
    values[part.type] = part.value;
  });

  const date = new Date(
    `${values.year}-${values.month}-${values.day}T12:00:00Z`
  );

  date.setUTCDate(date.getUTCDate() + offset);

  return date.toISOString().slice(0, 10);
}

async function fetchFootball(endpoint, params, apiKey) {
  const response = await fetch(
    `${API_BASE}${endpoint}?${params.toString()}`,
    {
      method: "GET",
      headers: {
        "x-apisports-key": apiKey,
        "Accept": "application/json"
      }
    }
  );

  const data = await response.json();

  if (!response.ok || (
    data.errors &&
    Object.keys(data.errors).length > 0
  )) {
    throw new Error(JSON.stringify({
      status: response.status,
      errors: data.errors || data.message || data
    }));
  }

  return data;
}

async function getFixturesForDate(date, apiKey) {
  const params = new URLSearchParams({
    date,
    timezone: TIMEZONE
  });

  const data = await fetchFootball(
    "/fixtures",
    params,
    apiKey
  );

  return data.response || [];
}

async function getFixturesForWindow(apiKey) {
  // The free plan currently permits this rolling date window.
  const dates = [
    getNigeriaDate(-1),
    getNigeriaDate(0),
    getNigeriaDate(1)
  ];

  const results = await Promise.all(
    dates.map(date => getFixturesForDate(date, apiKey))
  );

  const unique = new Map();

  results.flat().forEach(match => {
    if (match.fixture?.id) {
      unique.set(match.fixture.id, match);
    }
  });

  return [...unique.values()];
}

function sortMatches(matches, type) {
  return matches.sort((a, b) => {
    const dateA = new Date(a.fixture.date).getTime();
    const dateB = new Date(b.fixture.date).getTime();

    return type === "finished"
      ? dateB - dateA
      : dateA - dateB;
  });
}

function jsonError(message, details, status = 500) {
  return Response.json(
    { error: message, details },
    {
      status,
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}

export default async function handler(request) {
  try {
    if (request.method !== "GET") {
      return jsonError(
        "Only GET requests are allowed.",
        null,
        405
      );
    }

    const apiKey = Netlify.env.get("FOOTBALL_API_KEY");

    if (!apiKey) {
      return jsonError(
        "Football API key is missing.",
        "Check your Netlify environment variables."
      );
    }

    const url = new URL(request.url);
    const type = url.searchParams.get("type") || "live";

    let data;

    switch (type) {
      case "live": {
        const params = new URLSearchParams({
          live: "all",
          timezone: TIMEZONE
        });

        data = await fetchFootball(
          "/fixtures",
          params,
          apiKey
        );

        break;
      }

      case "today": {
        const params = new URLSearchParams({
          date: getNigeriaDate(),
          timezone: TIMEZONE
        });

        data = await fetchFootball(
          "/fixtures",
          params,
          apiKey
        );

        break;
      }

      case "upcoming":
      case "finished": {
        let matches = await getFixturesForWindow(apiKey);

        if (type === "upcoming") {
          matches = matches.filter(match =>
            UPCOMING_STATUSES.includes(
              match.fixture?.status?.short
            )
          );
        } else {
          matches = matches.filter(match =>
            FINISHED_STATUSES.includes(
              match.fixture?.status?.short
            )
          );
        }

        matches = sortMatches(matches, type);

        data = {
          get: "fixtures",
          parameters: {
            window: "Free-plan permitted date window"
          },
          errors: [],
          results: matches.length,
          response: matches
        };

        break;
      }

      case "details": {
        const id = url.searchParams.get("id");
        const section = url.searchParams.get("section");

        if (!id || !/^\d+$/.test(id)) {
          return jsonError(
            "A valid fixture ID is required.",
            null,
            400
          );
        }

        const endpoints = {
          events: "/fixtures/events",
          statistics: "/fixtures/statistics",
          lineups: "/fixtures/lineups"
        };

        if (!endpoints[section]) {
          return jsonError(
            "Invalid match details section.",
            null,
            400
          );
        }

        const params = new URLSearchParams({
          fixture: id
        });

        data = await fetchFootball(
          endpoints[section],
          params,
          apiKey
        );

        break;
      }

      default:
        return jsonError(
          "Invalid match type.",
          null,
          400
        );
    }

    return Response.json(data, {
      status: 200,
      headers: {
        "Cache-Control": "no-store"
      }
    });

  } catch (error) {
    let details = error.message;

    try {
      details = JSON.parse(error.message);
    } catch {
      // Keep the original error message.
    }

    return jsonError(
      "Football API returned an error.",
      details
    );
  }
}
