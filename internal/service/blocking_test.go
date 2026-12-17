package service

import (
	"context"
	"strings"
	"testing"

	"github.com/pablogtrz/tablon/internal/domain"
)

func mustIssue(t *testing.T, svc *Service, projectRef, title string, blockedBy ...string) domain.Issue {
	t.Helper()
	i, err := svc.CreateIssue(context.Background(), projectRef, CreateIssueInput{
		Title:     title,
		BlockedBy: blockedBy,
	})
	if err != nil {
		t.Fatalf("create issue %q: %v", title, err)
	}
	return i
}

func requireBlockedByField(t *testing.T, err error, contains string) {
	t.Helper()
	if err == nil {
		t.Fatalf("expected validation error containing %q", contains)
	}
	ve, ok := domain.AsValidation(err)
	if !ok {
		t.Fatalf("error = %v, want validation error", err)
	}
	if ve.Field != "blocked_by" {
		t.Fatalf("validation field = %q, want blocked_by", ve.Field)
	}
	if !strings.Contains(ve.Message, contains) {
		t.Fatalf("validation message = %q, want %q", ve.Message, contains)
	}
}

func TestIssueBlockingResolveOrderDedupeAndErrors(t *testing.T) {
	svc := newTestService(t)
	ctx := context.Background()
	project := mustProject(t, svc, "Project", "PRJ")
	other := mustProject(t, svc, "Other", "OTH")

	a1 := mustIssue(t, svc, project.ID, "A1")
	a2 := mustIssue(t, svc, project.ID, "A2")
	o1 := mustIssue(t, svc, other.ID, "O1")

	blocked := mustIssue(t, svc, project.ID, "Blocked", " "+a2.Identifier+" ", a1.ID, a2.ID)
	if len(blocked.BlockedBy) != 2 {
		t.Fatalf("blocked_by = %+v, want 2 refs", blocked.BlockedBy)
	}
	if blocked.BlockedBy[0].Identifier != a1.Identifier || blocked.BlockedBy[1].Identifier != a2.Identifier {
		t.Fatalf("blocked_by order = %+v", blocked.BlockedBy)
	}
	if blocked.BlockedBy[0].Title != "A1" || blocked.BlockedBy[1].ID != a2.ID {
		t.Fatalf("blocked_by refs = %+v", blocked.BlockedBy)
	}
	got, err := svc.GetIssue(ctx, blocked.ID)
	if err != nil {
		t.Fatalf("get blocked: %v", err)
	}
	if len(got.BlockedBy) != 2 || got.BlockedBy[0].ID != a1.ID {
		t.Fatalf("stored blocked_by = %+v", got.BlockedBy)
	}

	plain := mustIssue(t, svc, project.ID, "Plain")
	if plain.BlockedBy == nil || len(plain.BlockedBy) != 0 {
		t.Fatalf("plain blocked_by = %#v, want non-nil empty", plain.BlockedBy)
	}

	_, err = svc.CreateIssue(ctx, project.ID, CreateIssueInput{Title: "Empty ref", BlockedBy: []string{"  "}})
	requireBlockedByField(t, err, "non-empty")

	_, err = svc.CreateIssue(ctx, project.ID, CreateIssueInput{Title: "Missing", BlockedBy: []string{"PRJ-999"}})
	requireBlockedByField(t, err, "does not exist")

	_, err = svc.CreateIssue(ctx, project.ID, CreateIssueInput{Title: "Cross", BlockedBy: []string{o1.Identifier}})
	requireBlockedByField(t, err, "same project")

	_, err = svc.UpdateIssue(ctx, a1.ID, UpdateIssueInput{BlockedBySet: true, BlockedBy: []string{a1.ID}})
	requireBlockedByField(t, err, "cannot block itself")
	gotA1, err := svc.GetIssue(ctx, a1.ID)
	if err != nil {
		t.Fatalf("get a1: %v", err)
	}
	if len(gotA1.BlockedBy) != 0 {
		t.Fatalf("self block persisted: %+v", gotA1.BlockedBy)
	}
}

func TestIssueBlockingUpdateReplacementPreservationAndCycle(t *testing.T) {
	svc := newTestService(t)
	ctx := context.Background()
	project := mustProject(t, svc, "Project", "PRJ")

	a := mustIssue(t, svc, project.ID, "A")
	b := mustIssue(t, svc, project.ID, "B")
	c := mustIssue(t, svc, project.ID, "C")
	d := mustIssue(t, svc, project.ID, "D")

	updated, err := svc.UpdateIssue(ctx, a.ID, UpdateIssueInput{
		BlockedBySet: true,
		BlockedBy:    []string{d.Identifier, b.ID},
	})
	if err != nil {
		t.Fatalf("set blockers: %v", err)
	}
	if len(updated.BlockedBy) != 2 || updated.BlockedBy[0].Identifier != b.Identifier ||
		updated.BlockedBy[1].Identifier != d.Identifier {
		t.Fatalf("set blocked_by = %+v", updated.BlockedBy)
	}

	updated, err = svc.UpdateIssue(ctx, a.ID, UpdateIssueInput{
		BlockedBySet: true,
		BlockedBy:    []string{c.ID},
	})
	if err != nil {
		t.Fatalf("replace blockers: %v", err)
	}
	if len(updated.BlockedBy) != 1 || updated.BlockedBy[0].ID != c.ID {
		t.Fatalf("replaced blocked_by = %+v", updated.BlockedBy)
	}

	title := "A renamed"
	updated, err = svc.UpdateIssue(ctx, a.ID, UpdateIssueInput{Title: &title})
	if err != nil {
		t.Fatalf("title update: %v", err)
	}
	if updated.Title != title || len(updated.BlockedBy) != 1 || updated.BlockedBy[0].ID != c.ID {
		t.Fatalf("title update lost blockers: %+v", updated)
	}

	updated, err = svc.UpdateIssueStatus(ctx, a.ID, string(domain.IssueInProgress))
	if err != nil {
		t.Fatalf("status update: %v", err)
	}
	if updated.Status != domain.IssueInProgress || len(updated.BlockedBy) != 1 || updated.BlockedBy[0].ID != c.ID {
		t.Fatalf("status update lost blockers: %+v", updated)
	}

	updated, err = svc.UpdateIssue(ctx, a.ID, UpdateIssueInput{BlockedBySet: true, BlockedBy: []string{}})
	if err != nil {
		t.Fatalf("clear blockers: %v", err)
	}
	if updated.BlockedBy == nil || len(updated.BlockedBy) != 0 {
		t.Fatalf("cleared blocked_by = %#v, want non-nil empty", updated.BlockedBy)
	}

	if _, err := svc.UpdateIssue(ctx, a.ID, UpdateIssueInput{BlockedBySet: true, BlockedBy: []string{b.ID}}); err != nil {
		t.Fatalf("a blocked by b: %v", err)
	}
	changed := "B changed"
	_, err = svc.UpdateIssue(ctx, b.ID, UpdateIssueInput{
		Title:        &changed,
		BlockedBySet: true,
		BlockedBy:    []string{a.ID},
	})
	requireBlockedByField(t, err, "cycle")
	gotB, err := svc.GetIssue(ctx, b.ID)
	if err != nil {
		t.Fatalf("get b: %v", err)
	}
	if gotB.Title != "B" || len(gotB.BlockedBy) != 0 {
		t.Fatalf("failed cycle update partially applied: %+v", gotB)
	}
	gotA, err := svc.GetIssue(ctx, a.ID)
	if err != nil {
		t.Fatalf("get a: %v", err)
	}
	if len(gotA.BlockedBy) != 1 || gotA.BlockedBy[0].ID != b.ID {
		t.Fatalf("a blockers changed after cycle: %+v", gotA.BlockedBy)
	}

	if _, err := svc.UpdateIssue(ctx, b.ID, UpdateIssueInput{BlockedBySet: true, BlockedBy: []string{c.ID}}); err != nil {
		t.Fatalf("b blocked by c: %v", err)
	}
	cChanged := "C changed"
	_, err = svc.UpdateIssue(ctx, c.ID, UpdateIssueInput{
		Title:        &cChanged,
		BlockedBySet: true,
		BlockedBy:    []string{a.ID},
	})
	requireBlockedByField(t, err, "cycle")
	gotC, err := svc.GetIssue(ctx, c.ID)
	if err != nil {
		t.Fatalf("get c: %v", err)
	}
	if gotC.Title != "C" || len(gotC.BlockedBy) != 0 {
		t.Fatalf("failed transitive cycle update partially applied: %+v", gotC)
	}
}
