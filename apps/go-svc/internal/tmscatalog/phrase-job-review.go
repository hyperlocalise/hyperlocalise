package tmscatalog

import (
	"context"
	"net/url"
)

// JobReview reads the comments on the job's keys, with their replies.
func (p *phraseStrings) JobReview(ctx context.Context, projectID, jobID string) ([]ReviewThread, error) {
	job, err := p.job(ctx, projectID, jobID)
	if err != nil {
		return nil, err
	}
	if job == nil {
		return nil, ErrJobNotFound
	}
	ids := make([]string, len(job.Keys))
	for index, key := range job.Keys {
		ids[index] = key.ID
	}
	return chunked(ctx, ids, 1, phraseJobParallel, func(ctx context.Context, ids []string) ([]ReviewThread, error) {
		ref := job.ref(projectID, ids[0])
		comments, err := p.keyComments(ctx, ref, "", "asc")
		if err != nil {
			return nil, err
		}
		threads := []ReviewThread{}
		for _, comment := range comments {
			if comment.ID == "" || blank(comment.Message) {
				continue
			}
			thread := newReviewThread("phrase", projectID, jobID, reviewComment, "strings-key:"+ref.StringID+":"+comment.ID, comment.reviewed())
			thread.Item = &ReviewItem{StringID: ref.StringID}
			if len(comment.Locales) > 0 {
				thread.Item.Locale = phraseLocaleIdentifier(comment.Locales[0])
				thread.Locale = trimmedPtr(&thread.Item.Locale)
			}
			if comment.HasReplies {
				replies, err := p.keyComments(ctx, ref, "/"+url.PathEscape(comment.ID)+"/replies", "asc")
				if err != nil {
					return nil, err
				}
				for _, reply := range replies {
					if reply.ID != "" && !blank(reply.Message) {
						thread.Comments = append(thread.Comments, reply.reviewed())
					}
				}
			}
			threads = append(threads, thread)
		}
		return threads, nil
	})
}

func (c phraseComment) reviewed() ReviewComment {
	mapped := mapPhraseComment(c, "")
	comment := ReviewComment{ID: mapped.ID, Body: mapped.Text, CreatedAt: trimmedPtr(c.CreatedAt), UpdatedAt: firstPtr(c.UpdatedAt, c.CreatedAt)}
	if c.User != nil {
		comment.Author = &ReviewAuthor{ID: trimmedPtr(&c.User.ID), Username: trimmedPtr(c.User.Username), DisplayName: mapped.Author}
	}
	return comment
}

// The web app does not offer to post findings to Phrase.
func (p *phraseStrings) openFindings(context.Context, string, []string) ([]StringComment, error) {
	return nil, ErrUnsupported
}

func (p *phraseStrings) postFinding(context.Context, string, JobFinding) (*StringComment, error) {
	return nil, ErrUnsupported
}
