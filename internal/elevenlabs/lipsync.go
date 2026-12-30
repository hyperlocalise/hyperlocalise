package elevenlabs

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	lipsyncPath = "/v1/lipsync"

	// LipsyncModel is the one lipsync model ElevenLabs offers, and its default.
	LipsyncModel = "eleven_lipsync_v1"

	// defaultLipsyncPollInterval follows the ElevenLabs advice to check a
	// job every 10 to 30 seconds: it takes several times the video's length.
	defaultLipsyncPollInterval = 10 * time.Second
	// lipsyncCleanupTimeout bounds the delete that follows a job, which runs
	// even when the caller's context has ended.
	lipsyncCleanupTimeout = 30 * time.Second
	// maxLipsyncVideoBytes bounds the synced video read into memory when the
	// caller sets no Download. Callers with smaller inputs should set a
	// Download with a tighter cap.
	maxLipsyncVideoBytes = 1 << 30

	lipsyncStatusCompleted = "completed"
	lipsyncStatusFailed    = "failed"

	lipsyncVideoName = "video"
	lipsyncAudioName = "audio"
)

// LipsyncRequest re-times the lips in a video to new speech. Without Audio
// the lips follow the video's own soundtrack.
type LipsyncRequest struct {
	Video            []byte
	VideoContentType string
	// Audio is an audio file, or a video whose soundtrack is used. It must
	// not be longer than the video.
	Audio            []byte
	AudioContentType string
	// PollInterval overrides how often the job's status is checked.
	PollInterval time.Duration
	// Download fetches the signed synced-video URL. Set it to apply the
	// caller's own size cap and address checks. Without it the client
	// downloads over https with its own HTTP client.
	Download func(ctx context.Context, signedURL string) ([]byte, error)
	// ID continues a job that was started before, instead of starting one from Video.
	ID string
	// Started is told the ID of a job as soon as it was started. Set it when another call may
	// continue the job: a call that is canceled then leaves the job at ElevenLabs.
	Started func(id string)
}

// Lipsync is a finished lipsync: the synced video, in MP4.
type Lipsync struct {
	ID              string
	Bytes           []byte
	ContentType     string
	DurationSeconds float64
}

// LipsyncFailure is why ElevenLabs could not sync a video. Code is one of
// source_download_failed, source_media_unreadable, source_too_long,
// no_audio, audio_longer_than_video or internal_error.
type LipsyncFailure struct {
	Code      string `json:"code"`
	Message   string `json:"message"`
	Retryable bool   `json:"retryable"`
}

type lipsyncJob struct {
	ID        string          `json:"lipsync_id"`
	Status    string          `json:"status"`
	DurationS *float64        `json:"duration_s"`
	Outputs   *lipsyncOutputs `json:"outputs"`
	Error     json.RawMessage `json:"error"`
}

type lipsyncOutputs struct {
	SyncedVideo string `json:"synced_video"`
}

// CreateLipsync runs a lipsync to completion: starts the job, polls until
// ElevenLabs has synced the video (or ctx ends), downloads the synced video,
// then deletes the job so ElevenLabs keeps none of the media. With an ID it continues that job.
func (c *Client) CreateLipsync(ctx context.Context, req LipsyncRequest) (Lipsync, error) {
	if req.ID == "" && len(req.Video) == 0 {
		return Lipsync{}, newError(ErrorCodeValidation, "video is required", lipsyncPath, 0)
	}
	id := req.ID
	if id == "" {
		started, err := c.startLipsync(ctx, req)
		if err != nil {
			return Lipsync{}, err
		}
		id = started
		if req.Started != nil {
			req.Started(id)
		}
	}
	defer func() {
		if req.Started != nil && errors.Is(ctx.Err(), context.Canceled) {
			return
		}
		c.deleteLipsync(ctx, id)
	}()

	interval := req.PollInterval
	if interval <= 0 {
		interval = defaultLipsyncPollInterval
	}
	job, err := c.waitForLipsync(ctx, id, interval)
	if err != nil {
		return Lipsync{}, err
	}
	if job.Outputs == nil || strings.TrimSpace(job.Outputs.SyncedVideo) == "" {
		return Lipsync{}, newError(ErrorCodeInvalidResponse, "ElevenLabs returned no synced video", lipsyncPath, 0)
	}
	body, err := c.downloadSyncedVideo(ctx, req, job.Outputs.SyncedVideo)
	if err != nil {
		return Lipsync{}, err
	}
	out := Lipsync{ID: id, Bytes: body, ContentType: "video/mp4"}
	if job.DurationS != nil {
		out.DurationSeconds = *job.DurationS
	}
	return out, nil
}

func (c *Client) startLipsync(ctx context.Context, req LipsyncRequest) (string, error) {
	files := []multipartFile{{
		Field:       "video_file",
		Name:        lipsyncVideoName,
		Bytes:       req.Video,
		ContentType: req.VideoContentType,
	}}
	if len(req.Audio) > 0 {
		files = append(files, multipartFile{
			Field:       "audio_file",
			Name:        lipsyncAudioName,
			Bytes:       req.Audio,
			ContentType: req.AudioContentType,
		})
	}
	fields := url.Values{"model_id": {LipsyncModel}}
	body, _, err := c.doMultipartFiles(ctx, lipsyncPath, nil, fields, files)
	if err != nil {
		return "", err
	}
	var created lipsyncJob
	if err := json.Unmarshal(body, &created); err != nil || strings.TrimSpace(created.ID) == "" {
		return "", newError(ErrorCodeInvalidResponse, "ElevenLabs returned no lipsync id", lipsyncPath, 0)
	}
	return created.ID, nil
}

func (c *Client) waitForLipsync(ctx context.Context, id string, interval time.Duration) (lipsyncJob, error) {
	path := lipsyncPath + "/" + url.PathEscape(id)
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		var job lipsyncJob
		if err := c.doJSON(ctx, http.MethodGet, path, nil, &job); err != nil {
			return lipsyncJob{}, err
		}
		switch job.Status {
		case lipsyncStatusCompleted:
			return job, nil
		case lipsyncStatusFailed:
			return lipsyncJob{}, lipsyncFailureError(job.Error, path)
		}
		select {
		case <-ctx.Done():
			return lipsyncJob{}, ctx.Err()
		case <-ticker.C:
		}
	}
}

// lipsyncFailureError reads a failed job's error. The guide documents it as
// `{code, message, retryable}`; the API reference shows `{message_type,
// error}`, so both are read. A failure ElevenLabs may get past on another
// try is reported as unavailable; a problem with the media as invalid.
func lipsyncFailureError(raw json.RawMessage, path string) *Error {
	failure := parseLipsyncFailure(raw)
	message := strings.TrimSpace(failure.Message)
	if message == "" {
		message = "ElevenLabs could not lipsync the video"
	}
	switch {
	case failure.Retryable:
		return newError(ErrorCodeUpstreamUnavailable, message, path, 0)
	case failure.Code == "" || failure.Code == "internal_error":
		return newError(ErrorCodeUpstream, message, path, 0)
	default:
		return newError(ErrorCodeValidation, message, path, 0)
	}
}

// parseLipsyncFailure reads a failed lipsync job's `error` in either shape
// ElevenLabs documents. A code it does not name is read as internal_error.
func parseLipsyncFailure(raw json.RawMessage) LipsyncFailure {
	var failure LipsyncFailure
	if len(raw) == 0 || string(raw) == "null" {
		return failure
	}
	var text string
	if err := json.Unmarshal(raw, &text); err == nil {
		failure.Message = text
		return failure
	}
	var payload struct {
		LipsyncFailure
		Error string `json:"error"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		return failure
	}
	failure = payload.LipsyncFailure
	if failure.Message == "" {
		failure.Message = payload.Error
	}
	switch failure.Code {
	case "", "source_download_failed", "source_media_unreadable", "source_too_long", "no_audio", "audio_longer_than_video", "internal_error":
	default:
		failure.Code = "internal_error"
	}
	return failure
}

// downloadSyncedVideo fetches a synced video through req.Download, or over
// https with the client's own HTTP client. The URL is signed, so the API
// key is not sent with it.
func (c *Client) downloadSyncedVideo(ctx context.Context, lipsync LipsyncRequest, signed string) ([]byte, error) {
	parsed, err := url.Parse(strings.TrimSpace(signed))
	if err != nil || parsed.Scheme != "https" || parsed.Host == "" || parsed.User != nil {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned an invalid synced video URL", lipsyncPath, 0)
	}
	if lipsync.Download != nil {
		body, err := lipsync.Download(ctx, parsed.String())
		if err != nil {
			return nil, err
		}
		if len(body) == 0 {
			return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned an empty synced video", lipsyncPath, 0)
		}
		return body, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, parsed.String(), nil)
	if err != nil {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned an invalid synced video URL", lipsyncPath, 0)
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 1<<10))
		return nil, httpError(resp.StatusCode, lipsyncPath, "could not download the synced video")
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxLipsyncVideoBytes+1))
	if err != nil {
		return nil, err
	}
	if len(body) == 0 {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned an empty synced video", lipsyncPath, 0)
	}
	if len(body) > maxLipsyncVideoBytes {
		return nil, newError(ErrorCodeInvalidResponse, "ElevenLabs returned a synced video that is too large", lipsyncPath, 0)
	}
	return body, nil
}

// deleteLipsync removes the job and its media from ElevenLabs. It is best
// effort: ElevenLabs deletes the job itself when it expires.
func (c *Client) deleteLipsync(ctx context.Context, id string) {
	cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), lipsyncCleanupTimeout)
	defer cancel()
	_, _, _ = c.do(cleanup, http.MethodDelete, lipsyncPath+"/"+url.PathEscape(id), nil, nil)
}
