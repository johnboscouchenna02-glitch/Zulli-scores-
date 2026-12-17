const API_BASE = "https://v3.football.api-sports.io";
const TIMEZONE = "Africa/Lagos";

const FINISHED_STATUSES = [
  "FT",
  "AET",
  "PEN",
  "AWD",
  "WO"
];

const UPCOMING_STATUSES = [
  "NS",
  "TBD",
  "PST"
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

function sortMatches(matches, type) {
  return matches.sort((a, b) => {
    const dateA = new Date(a.fixture.date).getTime();
    const dateB = new Date(b.fixture.date).getTime();

    return type === "finished"
      ? dateB - dateA
      : dateA - dateB;
  });
}

async function apiRequest(endpoint, params, apiKey) {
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

  if (response.status === 204) {
    return [];
  }

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      JSON.stringify(
        data.errors || data.message || data
      )
    );
  }

  if (
    data.errors &&
    Object.keys(data.errors).length > 0
  ) {
    throw new Error(
      JSON.stringify(data.errors)
    );
  }

  return data.response || [];
}

// Retrieve fixtures for one calendar date.
async function getFixturesForDate(date, apiKey) {
  const params = new URLSearchParams({
    date,
    timezone: TIMEZONE
  });

  return apiRequest("/fixtures", params, apiKey);
}

// Retrieve fixtures across multiple dates.
async function getFixturesForRange(start, end, apiKey) {
  const dates = [];

  for (let day = start; day <= end; day++) {
    dates.push(getNigeriaDate(day));
  }

  const allMatches = [];

  // Make requests in smaller batches.
  for (let i = 0; i < dates.length; i += 5) {
    const batch = dates.slice(i, i + 5);

    const responses = await Promise.all(
      batch.map(date =>
        getFixturesForDate(date, apiKey)
      )
    );

    responses.forEach(matches => {
      allMatches.push(...matches);
    });
  }

  // Remove duplicate fixtures.
  const uniqueMatches = Array.from(
    new Map(
      allMatches.map(match => [
        match.fixture.id,
        match
      ])
    ).values()
  );

  return uniqueMatches;
}

export default async function handler(request) {
  try {
    if (request.method !== "GET") {
      return Response.json(
        { error: "Only GET requests are allowed." },
        { status: 405 }
      );
    }

    const apiKey = Netlify.env.get("FOOTBALL_API_KEY");

    if (!apiKey) {
      return Response.json(
        {
          error: "Football API key is missing. Check Netlify settings."
        },
        { status: 500 }
      );
    }

    const url = new URL(request.url);

    const type = url.searchParams.get("type") || "live";

    let results = [];
    let endpoint = "/fixtures";
    let params = new URLSearchParams();

    switch (type) {

      // LIVE MATCHES
      case "live": {
        params.set("live", "all");

        results = await apiRequest(
          endpoint,
          params,
          apiKey
        );

        break;
      }

      // TODAY'S MATCHES
      case "today": {
        results = await getFixturesForDate(
          getNigeriaDate(),
          apiKey
        );

        break;
      }

      // UPCOMING MATCHES: TODAY + NEXT 30 DAYS
      case "upcoming": {
        results = await getFixturesForRange(
          0,
          30,
          apiKey
        );

        results = results.filter(match =>
          UPCOMING_STATUSES.includes(
            match.fixture?.status?.short
          )
        );

        results = sortMatches(results, "upcoming");

        break;
      }

      // FINISHED MATCHES: PREVIOUS 30 DAYS
      case "finished": {
        results = await getFixturesForRange(
          -30,
          0,
          apiKey
        );

        results = results.filter(match =>
          FINISHED_STATUSES.includes(
            match.fixture?.status?.short
          )
        );

        results = sortMatches(results, "finished");

        break;
      }

      // MATCH CENTRE
      case "details": {
        const id = url.searchParams.get("id");
        const section = url.searchParams.get("section");

        if (!id || !/^\d+$/.test(id)) {
          return Response.json(
            {
              error: "A valid fixture ID is required."
            },
            { status: 400 }
          );
        }

        const endpoints = {
          events: "/fixtures/events",
          statistics: "/fixtures/statistics",
          lineups: "/fixtures/lineups"
        };

        if (!endpoints[section]) {
          return Response.json(
            {
              error: "Invalid match details section."
            },
            { status: 400 }
          );
        }

        endpoint = endpoints[section];

        params.set("fixture", id);

        results = await apiRequest(
          endpoint,
          params,
          apiKey
        );

        return Response.json(
          {
            results: results.length,
            response: results
          },
          {
            status: 200,
            headers: {
              "Cache-Control": "public, max-age=30"
            }
          }
        );
      }

      default:
        return Response.json(
          { error: "Invalid match type." },
          { status: 400 }
        );
    }

    return Response.json(
      {
        results: results.length,
        response: results
      },
      {
        status: 200,
        headers: {
          "Cache-Control":
            type === "finished"
              ? "public, max-age=1800"
              : type === "upcoming"
                ? "public, max-age=900"
                : "no-store"
        }
      }
    );

  } catch (error) {
    return Response.json(
      {
        error: "Football API returned an error.",
        details: error.message
      },
      { status: 502 }
    );
  }
}
