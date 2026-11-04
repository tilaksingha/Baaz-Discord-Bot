// Spotify Manager Utility
// Handles Spotify API Requests, User Profile Fetching, And Playlist Track Resolution

const config = require('../config.json');

class SpotifyManager {
    constructor() {
        this.baseUrl = 'https://api.spotify.com/v1';
        this.clientId = config.SpotifyID || config.spotify?.clientId;
        this.clientSecret = config.SpotifySecret || config.spotify?.clientSecret;
        this.accessToken = null;
        this.tokenExpiry = 0;
    }

    async getAccessToken() {
        try {
            if (this.accessToken && Date.now() < this.tokenExpiry) {
                return this.accessToken;
            }

            if (!this.clientId || !this.clientSecret) {
                console.error('[Spotify Manager] Spotify Credentials Not Configured');
                return null;
            }

            const tokenEndpoint = 'https://accounts.spotify.com/api/token';
            const authString = Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64');

            const response = await fetch(tokenEndpoint, {
                method: 'POST',
                headers: {
                    'Authorization': `Basic ${authString}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: 'grant_type=client_credentials',
            });

            const data = await response.json();

            if (data.access_token) {
                this.accessToken = data.access_token;
                this.tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
                return this.accessToken;
            }

            console.error('[Spotify Manager] Failed To Obtain Spotify Access Token:', data.error_description || data.error || 'Unknown Error');
            return null;
        } catch (error) {
            console.error('[Spotify Manager] Error Obtaining Spotify Access Token:', error.message);
            return null;
        }
    }

    async apiRequest(endpoint, method = 'GET') {
        try {
            const token = await this.getAccessToken();
            if (!token) return null;

            const response = await fetch(`${this.baseUrl}${endpoint}`, {
                method,
                headers: {
                    'Authorization': `Bearer ${token}`,
                },
            });

            if (!response.ok) {
                console.error(`[Spotify Manager] API Request Failed: ${response.status} ${response.statusText}`);
                return null;
            }

            return await response.json();
        } catch (error) {
            console.error(`[Spotify Manager] API Request Error At ${endpoint}:`, error.message);
            return null;
        }
    }

    parseSpotifyUrl(url) {
        try {
            if (!url || typeof url !== 'string') return null;

            const patterns = {
                playlist: /spotify\.com\/playlist\/([a-zA-Z0-9]+)/,
                user: /spotify\.com\/user\/([a-zA-Z0-9_.-]+)/,
                track: /spotify\.com\/track\/([a-zA-Z0-9]+)/,
                album: /spotify\.com\/album\/([a-zA-Z0-9]+)/,
            };

            for (const [type, pattern] of Object.entries(patterns)) {
                const match = url.match(pattern);
                if (match) {
                    return { id: match[1], type };
                }
            }

            return null;
        } catch (error) {
            console.error('[Spotify Manager] Error Parsing Spotify URL:', error.message);
            return null;
        }
    }

    async fetchUserData(profileUrl) {
        try {
            const parsed = this.parseSpotifyUrl(profileUrl);
            if (!parsed || parsed.type !== 'user') return null;

            const data = await this.apiRequest(`/users/${parsed.id}`);
            if (!data) return null;

            return {
                id: data.id,
                displayName: data.display_name || data.id,
                url: data.external_urls?.spotify || profileUrl,
                images: data.images || [],
            };
        } catch (error) {
            console.error('[Spotify Manager] Error Fetching Spotify User Data:', error.message);
            return null;
        }
    }

    async fetchUserPlaylists(profileUrl) {
        try {
            const parsed = this.parseSpotifyUrl(profileUrl);
            if (!parsed || parsed.type !== 'user') return null;

            const userData = await this.fetchUserData(profileUrl);
            if (!userData) return null;

            const data = await this.apiRequest(`/users/${parsed.id}/playlists?limit=50`);
            if (!data?.items) return null;

            return data.items
                .filter(playlist => playlist && playlist.public && playlist.tracks?.total > 0)
                .map(playlist => ({
                    id: playlist.id,
                    name: playlist.name,
                    url: playlist.external_urls?.spotify,
                    coverUrl: playlist.images?.[0]?.url,
                    trackCount: playlist.tracks?.total || 0,
                    owner: playlist.owner?.display_name || playlist.owner?.id,
                }));
        } catch (error) {
            console.error('[Spotify Manager] Error Fetching Spotify Playlists:', error.message);
            return null;
        }
    }

    async fetchPlaylistTracks(playlistId, limit = 100) {
        try {
            const tracks = [];
            let offset = 0;
            const maxPerRequest = 50;

            while (tracks.length < limit) {
                const data = await this.apiRequest(`/playlists/${playlistId}/tracks?limit=${maxPerRequest}&offset=${offset}`);

                if (!data?.items?.length) break;

                const processedTracks = data.items
                    .filter(item => item && item.track && !item.track.is_local)
                    .map(item => ({
                        name: item.track.name,
                        artist: (item.track.artists || []).map(a => a.name).join(', '),
                        album: item.track.album?.name,
                        duration: item.track.duration_ms,
                        url: item.track.external_urls?.spotify,
                        albumCoverUrl: item.track.album?.images?.[0]?.url,
                        uri: item.track.uri,
                    }));

                tracks.push(...processedTracks);
                offset += maxPerRequest;

                if (data.items.length < maxPerRequest) break;
            }

            return tracks.slice(0, limit);
        } catch (error) {
            console.error('[Spotify Manager] Error Fetching Spotify Playlist Tracks:', error.message);
            return null;
        }
    }
}

const spotifyManager = new SpotifyManager();

module.exports = {
    SpotifyManager,
    spotifyManager,
};
