import os
import asyncio
import random
import re
from typing import Optional, List, Dict, Any
from contextlib import asynccontextmanager
from fastapi import FastAPI, Query, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import httpx

# In-memory Indian catalog cache for instant responses
INDIAN_TRACKS_POOL: List[Dict[str, Any]] = []
SEARCH_CACHE: Dict[str, List[Dict[str, Any]]] = {}
YOUTUBE_CACHE: Dict[str, List[str]] = {}

# Curated list of Indian music terms prioritizing latest 2025-2026 & Instagram-trending songs
HINDI_SEARCH_TERMS = [
    "Top Hindi hits",
    "Bollywood trending songs",
    "Hindi viral reels",
    "Rito Riba",
    "Madhubanti Bagchi",
    "Shararat song",
    "King Bollywood songs",
    "Paresh Pahuja",
    "Aditya Rikhari",
    "Shashwat Sachdev",
    "Faheem Abdullah",
    "Talwiinder",
    "Jasmine Sandlas",
    "Arijit Singh",
    "Anuv Jain",
    "Vishal Mishra",
    "Pritam",
    "King Hindi"
]

MARATHI_SEARCH_TERMS = [
    "Marathi trending songs",
    "Eetha Marathi",
    "Tu Chandwa Marathi",
    "Sanju Rathod Kaali Bindi",
    "Sanju Rathod",
    "Prashant Nakti",
    "SAMBATA",
    "Ajay-Atul hits",
    "Latest Marathi hits"
]

PUNJABI_SEARCH_TERMS = [
    "Trending Punjabi hits",
    "Diljit Dosanjh"
]

INDIAN_SEARCH_TERMS = HINDI_SEARCH_TERMS + MARATHI_SEARCH_TERMS + PUNJABI_SEARCH_TERMS

DEEZER_SEARCH_URL = "https://api.deezer.com/search"
HTTP_TIMEOUT = httpx.Timeout(6.0, connect=3.0)

def normalize_title_for_dedup(raw_title: str) -> str:
    """Normalize every track's title by lowercasing and stripping parenthetical/bracketed suffixes like (From "..."), [Remix], - Single, and featuring tags."""
    if not raw_title:
        return ""
    t = raw_title.lower().strip()
    # Strip parenthetical or bracketed suffixes like (From "..."), [Remix], (feat. ...), (with ...), etc.
    t = re.sub(r'[\(\[][^\)\]]*[\)\]]', '', t)
    # Strip suffixes like "- single", "- ep", "- remix", "- from ...", etc.
    t = re.sub(r'\s*-\s*(?:single|ep|remix|from\s+.*|original.*|soundtrack.*)$', '', t, flags=re.IGNORECASE)
    # Strip featuring / with tags
    t = re.sub(r'\s*(?:feat\.?|ft\.?|featuring|with)\s+.*$', '', t, flags=re.IGNORECASE)
    # Strip non-alphanumeric except spaces
    t = re.sub(r'[^\w\s]', '', t)
    t = re.sub(r'\s+', ' ', t).strip()
    return t

def extract_primary_artist(raw_artist: str) -> str:
    """Extract primary artist name by lowercasing and stripping secondary/featuring artists."""
    if not raw_artist:
        return ""
    a = raw_artist.lower().strip()
    # Split on delimiters like comma, &, /, ft., feat., 'and'
    a = re.split(r'[,&/]|\bfeat\.?\b|\bft\.?\b|\bfeaturing\b|\band\b', a)[0].strip()
    a = re.sub(r'[^\w\s]', '', a)
    a = re.sub(r'\s+', ' ', a).strip()
    return a

def make_dedup_key(title: str, artist: str) -> str:
    clean_title = normalize_title_for_dedup(title)
    primary_artist = extract_primary_artist(artist)
    return f"{clean_title}|{primary_artist}"

def clean_song_title(raw_title: str) -> str:
    """Strip long bracketed remaster / anniversary / redundant suffixes."""
    if not raw_title:
        return "Unknown Track"
    t = raw_title.strip()
    t = re.sub(r'\s*[\(\[](?:From\s+["\'][^"\']+["\']|From\s+[^\)\]]+|Remastered|Remaster|Deluxe|Anniversary|Original Motion Picture Soundtrack|Remix|Official Audio|Lyrical|Video)[^\)\]]*[\)\]]', '', t, flags=re.IGNORECASE)
    t = re.sub(r'\s*-\s*(?:From\s+.*|Remastered|20\d\d Remaster|Deluxe Version|Single|Original Soundtrack).*$', '', t, flags=re.IGNORECASE)
    return t.strip() or raw_title.strip()

def format_track_duration(seconds: int) -> str:
    """Format seconds into M:SS."""
    if not seconds or seconds <= 0:
        return "3:30"
    m = seconds // 60
    s = seconds % 60
    return f"{m}:{s:02d}"

def extract_release_year(date_val: Any) -> str:
    """Extract 4-digit release year or default cleanly."""
    if date_val:
        m = re.search(r'\b(19\d\d|20\d\d)\b', str(date_val))
        if m:
            return m.group(1)
    return "2025"

def derive_language_and_genre(term: str, primary_genre: str = "") -> tuple:
    """Derive primary language and genre tag based on query group."""
    if term in PUNJABI_SEARCH_TERMS or "punjabi" in f"{term} {primary_genre}".lower():
        return "Punjabi", "Punjabi"
    elif term in MARATHI_SEARCH_TERMS or "marathi" in f"{term} {primary_genre}".lower():
        return "Marathi", "Marathi"
    else:
        return "Hindi", "Bollywood"

def derive_tags(term: str, language: str, dur_str: str) -> List[str]:
    """Generate 2-3 concise pill badges for the HUD overlay."""
    t = term.lower()
    if "romantic" in t:
        vibe = "Romantic"
    elif "reels" in t or "viral" in t:
        vibe = "Viral Reels"
    else:
        vibe = "Trending"
    return [language, vibe, dur_str] if dur_str else [language, vibe]

def normalize_popularity(rank: Any, track_id: str = "") -> int:
    """Normalize popularity score to a 0–100 integer."""
    try:
        if rank is not None:
            r = int(rank)
            if 0 < r <= 100:
                return r
            if r > 100:
                score = int((r / 1000000.0) * 100)
                return min(98, max(50, score))
    except (ValueError, TypeError):
        pass
    seed = sum(ord(c) for c in str(track_id)) if track_id else 42
    return 75 + (seed % 24)

def track_sort_key(t: Dict[str, Any]):
    """Sort key: newest release year (2026 -> 2025 -> 2024), break ties by popularity & rank descending."""
    try:
        yr = int(t.get("year") or 2024)
    except (ValueError, TypeError):
        yr = 2024
    pop = int(t.get("popularity") or 0)
    raw_rank = int(t.get("rank") or 0)
    return (yr, pop, raw_rank)

async def fetch_deezer_term(client: httpx.AsyncClient, term: str) -> List[Dict[str, Any]]:
    """Query Deezer API for a given search term."""
    try:
        url = f"{DEEZER_SEARCH_URL}?q={httpx.URL(term)}&limit=100"
        resp = await client.get(url, timeout=HTTP_TIMEOUT, headers={"User-Agent": "Mozilla/5.0"})
        if resp.status_code == 200:
            data = resp.json().get("data", [])
            tracks = []
            for item in data:
                album_data = item.get("album", {})
                cover_medium = album_data.get("cover_medium") or ""
                cover_big = album_data.get("cover_big") or ""
                cover = cover_big or cover_medium or album_data.get("cover") or ""
                preview = item.get("preview") or ""
                raw_title = item.get("title") or item.get("title_short") or "Unknown"
                title = clean_song_title(raw_title)
                artist = item.get("artist", {}).get("name") or "Unknown Artist"
                album = album_data.get("title") or f"{title} - Single"
                t_id = str(item.get("id"))
                dedup_key = make_dedup_key(title, artist)
                
                duration = int(item.get("duration", 0))
                dur_str = format_track_duration(duration)
                year = extract_release_year(item.get("release_date") or album_data.get("release_date"))
                language, genre = derive_language_and_genre(term)
                raw_rank = int(item.get("rank") or 0)
                pop = normalize_popularity(raw_rank, t_id)
                tags = derive_tags(term, language, dur_str)
                
                if cover and preview:
                    tracks.append({
                        "id": t_id,
                        "title": title,
                        "artist": artist,
                        "album": album,
                        "year": year,
                        "language": language,
                        "genre": genre,
                        "tags": tags,
                        "popularity": pop,
                        "rank": raw_rank,
                        "cover": cover,
                        "cover_medium": cover_medium,
                        "preview": preview,
                        "dedup_key": dedup_key
                    })
            return tracks
    except Exception as e:
        pass
    return []

async def fetch_itunes_term(client: httpx.AsyncClient, term: str, limit: int = 100) -> List[Dict[str, Any]]:
    """Query iTunes API with country=IN for Indian music."""
    try:
        url = f"https://itunes.apple.com/search?term={httpx.URL(term)}&media=music&limit={limit}&country=IN"
        resp = await client.get(url, timeout=HTTP_TIMEOUT, headers={"User-Agent": "Mozilla/5.0"})
        if resp.status_code == 200:
            results = resp.json().get("results", [])
            tracks = []
            for item in results:
                raw_cover = item.get("artworkUrl100", "")
                cover_medium = raw_cover.replace("100x100bb.jpg", "250x250bb.jpg") if raw_cover else ""
                cover = raw_cover.replace("100x100bb.jpg", "400x400bb.jpg") if raw_cover else ""
                preview = item.get("previewUrl", "")
                raw_title = item.get("trackName") or item.get("collectionName") or "Unknown"
                title = clean_song_title(raw_title)
                artist = item.get("artistName", "Unknown Artist")
                album = item.get("collectionName") or item.get("collectionCensoredName") or f"{title} - Single"
                t_id = str(item.get("trackId", ""))
                dedup_key = make_dedup_key(title, artist)
                
                duration = int(item.get("trackTimeMillis", 0)) // 1000
                dur_str = format_track_duration(duration)
                year = extract_release_year(item.get("releaseDate"))
                language, genre = derive_language_and_genre(term, item.get("primaryGenreName", ""))
                # Prioritize rank for 2026/2025 trending releases
                raw_rank = 920000 if year == "2026" else (840000 if year == "2025" else 650000)
                pop = normalize_popularity(raw_rank, t_id)
                tags = derive_tags(term, language, dur_str)
                
                if cover and preview:
                    tracks.append({
                        "id": t_id,
                        "title": title,
                        "artist": artist,
                        "album": album,
                        "year": year,
                        "language": language,
                        "genre": genre,
                        "tags": tags,
                        "popularity": pop,
                        "rank": raw_rank,
                        "cover": cover,
                        "cover_medium": cover_medium,
                        "preview": preview,
                        "dedup_key": dedup_key
                    })
            return tracks
    except Exception as e:
        pass
    return []

async def build_indian_catalog(target_count: int = 450) -> List[Dict[str, Any]]:
    """
    Concurrent multi-query Indian music catalog fetch across curated Indian terms.
    Deduplicates by track id AND album cover so every honeycomb tile shows a unique album cover.
    Prioritizes Hindi queries first, followed by Marathi and a small cap of Punjabi (~15%).
    Sorts Hindi tracks first by newest release year (2026 -> 2025 -> 2024) and popularity/rank descending,
    followed by Marathi tracks (similarly sorted), and finally Punjabi tracks (capped to ~15%).
    """
    async with httpx.AsyncClient(headers={"User-Agent": "Mozilla/5.0"}) as client:
        # Launch Deezer and iTunes queries concurrently grouped by language priority
        hindi_tasks = []
        for term in HINDI_SEARCH_TERMS:
            hindi_tasks.append(fetch_deezer_term(client, term))
            hindi_tasks.append(fetch_itunes_term(client, term, limit=100))

        marathi_tasks = []
        for term in MARATHI_SEARCH_TERMS:
            marathi_tasks.append(fetch_deezer_term(client, term))
            marathi_tasks.append(fetch_itunes_term(client, term, limit=100))

        punjabi_tasks = []
        for term in PUNJABI_SEARCH_TERMS:
            punjabi_tasks.append(fetch_deezer_term(client, term))
            punjabi_tasks.append(fetch_itunes_term(client, term, limit=100))

        all_tasks = hindi_tasks + marathi_tasks + punjabi_tasks
        all_results = await asyncio.gather(*all_tasks, return_exceptions=True)

        num_hindi = len(hindi_tasks)
        num_marathi = len(marathi_tasks)

        hindi_results = all_results[:num_hindi]
        marathi_results = all_results[num_hindi:num_hindi + num_marathi]
        punjabi_results = all_results[num_hindi + num_marathi:]

        seen_ids = set()
        seen_covers = set()
        seen_cover_mediums = set()
        seen_dedup_keys = set()

        hindi_tracks = []
        marathi_tracks = []
        punjabi_tracks = []

        # 1. Process Hindi tracks first (guarantees Hindi priority during deduplication)
        for res in hindi_results:
            if isinstance(res, list):
                for track in res:
                    t_id = track.get("id")
                    cover = track.get("cover")
                    cover_medium = track.get("cover_medium") or cover
                    preview = track.get("preview")
                    dedup_key = track.get("dedup_key") or make_dedup_key(track.get("title", ""), track.get("artist", ""))
                    if not t_id or not cover or not preview or not dedup_key:
                        continue
                    if (t_id not in seen_ids and 
                        cover not in seen_covers and 
                        cover_medium not in seen_cover_mediums and 
                        dedup_key not in seen_dedup_keys):
                        seen_ids.add(t_id)
                        seen_covers.add(cover)
                        seen_cover_mediums.add(cover_medium)
                        seen_dedup_keys.add(dedup_key)
                        track["language"] = "Hindi"
                        track["genre"] = track.get("genre") or "Bollywood"
                        hindi_tracks.append(track)

        # 2. Process Marathi tracks
        for res in marathi_results:
            if isinstance(res, list):
                for track in res:
                    t_id = track.get("id")
                    cover = track.get("cover")
                    cover_medium = track.get("cover_medium") or cover
                    preview = track.get("preview")
                    dedup_key = track.get("dedup_key") or make_dedup_key(track.get("title", ""), track.get("artist", ""))
                    if not t_id or not cover or not preview or not dedup_key:
                        continue
                    if (t_id not in seen_ids and 
                        cover not in seen_covers and 
                        cover_medium not in seen_cover_mediums and 
                        dedup_key not in seen_dedup_keys):
                        seen_ids.add(t_id)
                        seen_covers.add(cover)
                        seen_cover_mediums.add(cover_medium)
                        seen_dedup_keys.add(dedup_key)
                        track["language"] = "Marathi"
                        track["genre"] = "Marathi"
                        marathi_tracks.append(track)

        # 3. Process Punjabi tracks
        for res in punjabi_results:
            if isinstance(res, list):
                for track in res:
                    t_id = track.get("id")
                    cover = track.get("cover")
                    cover_medium = track.get("cover_medium") or cover
                    preview = track.get("preview")
                    dedup_key = track.get("dedup_key") or make_dedup_key(track.get("title", ""), track.get("artist", ""))
                    if not t_id or not cover or not preview or not dedup_key:
                        continue
                    if (t_id not in seen_ids and 
                        cover not in seen_covers and 
                        cover_medium not in seen_cover_mediums and 
                        dedup_key not in seen_dedup_keys):
                        seen_ids.add(t_id)
                        seen_covers.add(cover)
                        seen_cover_mediums.add(cover_medium)
                        seen_dedup_keys.add(dedup_key)
                        track["language"] = "Punjabi"
                        track["genre"] = "Punjabi"
                        punjabi_tracks.append(track)

        # Sort each language tier by newest release year & highest popularity/rank descending
        hindi_tracks.sort(key=track_sort_key, reverse=True)
        marathi_tracks.sort(key=track_sort_key, reverse=True)
        punjabi_tracks.sort(key=track_sort_key, reverse=True)

        # Cap Punjabi tracks to ~15% of the total pool
        max_punjabi = max(10, int((len(hindi_tracks) + len(marathi_tracks)) * 0.176))
        if len(punjabi_tracks) > max_punjabi:
            punjabi_tracks = punjabi_tracks[:max_punjabi]

        # Combine in exact language hierarchy: Hindi (top/center) -> Marathi -> Punjabi (~15%)
        combined_tracks = hindi_tracks + marathi_tracks + punjabi_tracks

        print(f"[Indian Catalog] Aggregated {len(combined_tracks)} tracks -> Hindi: {len(hindi_tracks)}, Marathi: {len(marathi_tracks)}, Punjabi: {len(punjabi_tracks)} ({len(punjabi_tracks)/len(combined_tracks)*100:.1f}%)")
        return combined_tracks

async def warmup_catalog():
    global INDIAN_TRACKS_POOL
    try:
        print("[Startup] Fetching 400+ Indian tracks pool...")
        tracks = await build_indian_catalog(target_count=450)
        if len(tracks) >= 300:
            INDIAN_TRACKS_POOL = tracks
            print(f"[Startup] Indian catalog ready with {len(INDIAN_TRACKS_POOL)} tracks.")
        else:
            print(f"[Startup] Warning: only {len(tracks)} tracks fetched.")
    except Exception as e:
        print(f"[Startup] Warmup error: {e}")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Warm up 400+ Indian catalog on startup
    asyncio.create_task(warmup_catalog())
    yield

app = FastAPI(title="Minimalist Indian Music Discovery", lifespan=lifespan)

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/api/tracks")
async def get_tracks(q: Optional[str] = Query(None, description="Search query")):
    """
    Returns a rich, deduplicated pool of 400+ Indian songs when q is empty.
    When q is provided, searches Deezer + iTunes and returns matching tracks.
    """
    global INDIAN_TRACKS_POOL

    if q and q.strip():
        search_query = q.strip()
        cache_key = search_query.lower()
        if cache_key in SEARCH_CACHE:
            return JSONResponse(content=SEARCH_CACHE[cache_key])

        # Custom search: query Deezer and iTunes
        async with httpx.AsyncClient(headers={"User-Agent": "Mozilla/5.0"}) as client:
            deezer_task = fetch_deezer_term(client, search_query)
            itunes_task = fetch_itunes_term(client, search_query, limit=100)
            deezer_res, itunes_res = await asyncio.gather(deezer_task, itunes_task, return_exceptions=True)

        combined = []
        if isinstance(deezer_res, list):
            combined.extend(deezer_res)
        if isinstance(itunes_res, list):
            combined.extend(itunes_res)

        # Deduplicate custom search results by dedup_key, cover, and id
        seen_ids = set()
        seen_covers = set()
        seen_cover_mediums = set()
        seen_dedup_keys = set()
        search_results = []
        for t in combined:
            t_id = t.get("id")
            cover = t.get("cover")
            cover_medium = t.get("cover_medium") or cover
            dedup_key = t.get("dedup_key") or make_dedup_key(t.get("title", ""), t.get("artist", ""))
            if (t_id not in seen_ids and 
                cover not in seen_covers and 
                cover_medium not in seen_cover_mediums and 
                dedup_key not in seen_dedup_keys):
                seen_ids.add(t_id)
                seen_covers.add(cover)
                seen_cover_mediums.add(cover_medium)
                seen_dedup_keys.add(dedup_key)
                search_results.append(t)

        search_results.sort(key=track_sort_key, reverse=True)
        SEARCH_CACHE[cache_key] = search_results
        return JSONResponse(content=search_results)

    # Empty query: return full pool sorted by latest (2026 -> 2025 -> 2024) and popularity
    if len(INDIAN_TRACKS_POOL) < 200:
        # If cache is not ready yet, fetch synchronously
        INDIAN_TRACKS_POOL = await build_indian_catalog(target_count=450)

    return JSONResponse(content=INDIAN_TRACKS_POOL)

@app.get("/api/proxy-audio")
async def proxy_audio(url: str = Query(..., description="Audio URL to proxy")):
    """Audio stream proxy to bypass browser CORS or mixed-content policies."""
    try:
        client = httpx.AsyncClient(timeout=10.0)
        req = client.build_request("GET", url)
        r = await client.send(req, stream=True)
        return StreamingResponse(
            r.aiter_bytes(),
            status_code=r.status_code,
            media_type=r.headers.get("content-type", "audio/mpeg"),
            headers={"Access-Control-Allow-Origin": "*"}
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/youtube")
async def get_youtube_video(q: str = Query(..., description="Song title and artist to find on YouTube")):
    """
    Fetches up to 3 matching YouTube videoIds using httpx to search YouTube for "{title} {artist} lyrical audio".
    Cached in memory so repeat plays are instant.
    """
    query = q.strip()
    cache_key = query.lower()
    if cache_key in YOUTUBE_CACHE:
        cached_ids = YOUTUBE_CACHE[cache_key]
        return JSONResponse({
            "videoId": cached_ids[0] if cached_ids else None,
            "videoIds": cached_ids,
            "query": query
        })

    search_term = query if "lyrical audio" in query.lower() else f"{query} lyrical audio"

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
    }
    try:
        async with httpx.AsyncClient(headers=headers, timeout=HTTP_TIMEOUT, follow_redirects=True) as client:
            resp = await client.get("https://www.youtube.com/results", params={"search_query": search_term})
            matches = re.findall(r'"videoId":"([a-zA-Z0-9_-]{11})"', resp.text)
            if not matches:
                matches = re.findall(r'/watch\?v=([a-zA-Z0-9_-]{11})', resp.text)

            unique_ids: List[str] = []
            seen_yt = set()
            for vid in matches:
                if vid not in seen_yt:
                    seen_yt.add(vid)
                    unique_ids.append(vid)
                    if len(unique_ids) >= 3:
                        break

            if unique_ids:
                YOUTUBE_CACHE[cache_key] = unique_ids
                return JSONResponse({
                    "videoId": unique_ids[0],
                    "videoIds": unique_ids,
                    "query": query
                })
    except Exception as e:
        print(f"YouTube search error for '{query}': {e}")

    return JSONResponse({"videoId": None, "videoIds": [], "query": query})

# Mount static files
static_dir = os.path.join(os.path.dirname(__file__), "static")
if not os.path.exists(static_dir):
    os.makedirs(static_dir, exist_ok=True)

app.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
