const API_BASE = "https://v3.football.api-sports.io";
const TIMEZONE = "Africa/Lagos";

function getNigeriaDate(offset = 0) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = {};
  parts.forEach(p => values[p.type] = p.value);

  const date = new Date(
    `${values.year}-${values.month}-${values.day}T12:00:00Z`
  );

  date.setUTCDate(date.getUTCDate() + offset);

  return date.toISOString().slice(0, 10);
}

const FINISHED_STATUSES = [
  "FT",
  "AET",
  "PEN",
  "AWD",
  "WO"
];

function sortMatches(matches, type) {
  return matches.sort((a, b) => {
    const dateA = new Date(a.fixture.date).getTime();
    const dateB = new Date(b.fixture.date).getTime();

    return type === "finished"
      ? dateB - dateA
      : dateA - dateB;
  });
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
        { error: "Football API key is missing. Check Netlify settings." },
        { status: 500 }
      );
    }

    const url = new URL(request.url);
    const type = url.searchParams.get("type") || "live";

    let endpoint = "/fixtures";

    const params = new URLSearchParams({
      timezone: TIMEZONE
    });

    switch (type) {

      // LIVE MATCHES
      case "live":
        params.set("live", "all");
        break;

      // TODAY'S MATCHES
      case "today":
        params.set("date", getNigeriaDate());
        break;

      // TODAY THROUGH THE NEXT 30 DAYS
      case "upcoming":
        params.set("from", getNigeriaDate(0));
        params.set("to", getNigeriaDate(30));
        break;

      // COMPLETED MATCHES FROM THE PREVIOUS 30 DAYS
      case "finished":
        params.set("from", getNigeriaDate(-30));
        params.set("to", getNigeriaDate(0));
        break;

      // MATCH CENTRE
      case "details": {
        const id = url.searchParams.get("id");
        const section = url.searchParams.get("section");

        if (!id || !/^\d+$/.test(id)) {
          return Response.json(
            { error: "A valid fixture ID is required." },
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
            { error: "Invalid match details section." },
            { status: 400 }
          );
        }

        endpoint = endpoints[section];

        params.delete("timezone");
        params.set("fixture", id);

        break;
      }

      default:
        return Response.json(
          { error: "Invalid match type." },
          { status: 400 }
        );
    }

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

    if (!response.ok) {
      const details = data.errors || data.message || data;

      return Response.json(
        {
          error: "Football API request failed.",
          details,
          upstreamStatus: response.status
        },
        { status: 502 }
      );
    }

    if (
      data.errors &&
      Object.keys(data.errors).length > 0
    ) {
      return Response.json(
        {
          error: "Football API returned an error.",
          details: data.errors
        },
        { status: 502 }
      );
    }

    let results = data.response || [];

    // KEEP ONLY COMPLETED MATCHES
    if (type === "finished") {
      results = results.filter(match =>
        FINISHED_STATUSES.includes(
          match.fixture?.status?.short
        )
      );
    }

    // KEEP ONLY MATCHES THAT HAVE NOT FINISHED
    if (type === "upcoming") {
      results = results.filter(match => {
        const status = match.fixture?.status?.short;

        return status === "NS" || status === "TBD";
      });
    }

    if (type === "upcoming" || type === "finished") {
      results = sortMatches(results, type);
    }

    return Response.json(
      {
        ...data,
        results: results.length,
        response: results
      },
      {
        status: 200,
        headers: {
          "Cache-Control": type === "details"
            ? "public, max-age=30"
            : "no-store"
        }
      }
    );

  } catch (error) {
    return Response.json(
      {
        error: "Unable to connect to the football service.",
        details: error.message
      },
      { status: 500 }
    );
  }
}
