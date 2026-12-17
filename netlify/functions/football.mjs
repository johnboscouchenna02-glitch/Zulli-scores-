const API_URL = "https://v3.football.api-sports.io/fixtures";
const TIMEZONE = "Africa/Lagos";

function getNigeriaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());

  const values = {};
  parts.forEach(p => values[p.type] = p.value);

  return `${values.year}-${values.month}-${values.day}`;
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

    const params = new URLSearchParams({
      timezone: TIMEZONE
    });

    switch (type) {
      case "live":
        params.set("live", "all");
        break;

      case "today":
        params.set("date", getNigeriaDate());
        break;

      case "upcoming":
        params.set("next", "50");
        break;

      case "finished":
        params.set("last", "50");
        break;

      default:
        return Response.json(
          { error: "Invalid match type." },
          { status: 400 }
        );
    }

    const response = await fetch(
      `${API_URL}?${params.toString()}`,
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
      return Response.json(
        {
          error: "Football API request failed.",
          details: data
        },
        { status: response.status }
      );
    }

    if (data.errors && Object.keys(data.errors).length > 0) {
      return Response.json(
        {
          error: "Football API returned an error.",
          details: data.errors
        },
        { status: 502 }
      );
    }

    return Response.json(data, {
      status: 200,
      headers: {
        "Cache-Control": "no-store"
      }
    });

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
