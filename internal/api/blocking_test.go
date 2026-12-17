package api_test

import (
	"encoding/json"
	"net/http"
	"testing"
)

func blockingCreateProject(t *testing.T, a *testAPI, name, identifier string) string {
	t.Helper()
	status, body := a.do(t, http.MethodPost, "/api/v1/projects", map[string]any{
		"name": name, "identifier": identifier,
	}, nil)
	if status != http.StatusCreated {
		t.Fatalf("create project status = %d, body = %s", status, body)
	}
	return decode[map[string]any](t, body)["id"].(string)
}

func blockingCreateIssue(t *testing.T, a *testAPI, projectID, title string, extra map[string]any) map[string]any {
	t.Helper()
	body := map[string]any{"title": title}
	for key, value := range extra {
		body[key] = value
	}
	status, raw := a.do(t, http.MethodPost, "/api/v1/projects/"+projectID+"/issues", body, nil)
	if status != http.StatusCreated {
		t.Fatalf("create issue %q status = %d, body = %s", title, status, raw)
	}
	return decode[map[string]any](t, raw)
}

func blockingRequireEmptyArray(t *testing.T, issue map[string]any, label string) {
	t.Helper()
	refs, ok := issue["blocked_by"].([]any)
	if !ok {
		t.Fatalf("%s blocked_by = %#v, want JSON array", label, issue["blocked_by"])
	}
	if len(refs) != 0 {
		t.Fatalf("%s blocked_by = %#v, want empty", label, refs)
	}
}

func blockingIdentifiers(t *testing.T, issue map[string]any) []string {
	t.Helper()
	refs, ok := issue["blocked_by"].([]any)
	if !ok {
		t.Fatalf("blocked_by = %#v, want JSON array", issue["blocked_by"])
	}
	ids := make([]string, 0, len(refs))
	for _, raw := range refs {
		ref, ok := raw.(map[string]any)
		if !ok {
			t.Fatalf("blocked_by ref = %#v", raw)
		}
		if ref["id"] == "" || ref["identifier"] == "" || ref["title"] == "" || ref["status"] == "" {
			t.Fatalf("blocked_by ref missing required fields: %#v", ref)
		}
		ids = append(ids, ref["identifier"].(string))
	}
	return ids
}

func blockingRequireValidationField(t *testing.T, body []byte) {
	t.Helper()
	var envelope struct {
		Error struct {
			Code    string `json:"code"`
			Details struct {
				Field string `json:"field"`
			} `json:"details"`
		} `json:"error"`
	}
	if err := json.Unmarshal(body, &envelope); err != nil {
		t.Fatalf("decode error body %q: %v", body, err)
	}
	if envelope.Error.Code != "validation_error" {
		t.Fatalf("error code = %q, body = %s", envelope.Error.Code, body)
	}
	if envelope.Error.Details.Field != "blocked_by" {
		t.Fatalf("validation field = %q, want blocked_by (body = %s)", envelope.Error.Details.Field, body)
	}
}

func TestIssueBlockingCreateReadListAndPatch(t *testing.T) {
	a := newTestAPI(t, "")
	projectID := blockingCreateProject(t, a, "Blocking", "BLK")

	issueA := blockingCreateIssue(t, a, projectID, "A", nil)
	blockingRequireEmptyArray(t, issueA, "created A")
	issueB := blockingCreateIssue(t, a, projectID, "B", nil)
	issueC := blockingCreateIssue(t, a, projectID, "C", nil)
	issueD := blockingCreateIssue(t, a, projectID, "D", nil)

	blocked := blockingCreateIssue(t, a, projectID, "Blocked", map[string]any{
		"blocked_by": []string{issueD["identifier"].(string), issueB["identifier"].(string)},
	})
	if ids := blockingIdentifiers(t, blocked); len(ids) != 2 ||
		ids[0] != issueB["identifier"].(string) || ids[1] != issueD["identifier"].(string) {
		t.Fatalf("created blocked_by = %+v", blocked["blocked_by"])
	}
	blockedID := blocked["id"].(string)

	status, body := a.do(t, http.MethodGet, "/api/v1/issues/"+blockedID, nil, nil)
	if status != http.StatusOK {
		t.Fatalf("get blocked status = %d, body = %s", status, body)
	}
	got := decode[map[string]any](t, body)
	if ids := blockingIdentifiers(t, got); len(ids) != 2 || ids[0] != issueB["identifier"].(string) ||
		ids[1] != issueD["identifier"].(string) {
		t.Fatalf("get blocked_by = %+v", got["blocked_by"])
	}
	firstRef := got["blocked_by"].([]any)[0].(map[string]any)
	if firstRef["id"] != issueB["id"] || firstRef["title"] != "B" || firstRef["status"] != "backlog" {
		t.Fatalf("blocked_by ref = %+v", firstRef)
	}

	status, body = a.do(t, http.MethodGet, "/api/v1/issues/"+issueA["identifier"].(string), nil, nil)
	if status != http.StatusOK {
		t.Fatalf("get A status = %d, body = %s", status, body)
	}
	blockingRequireEmptyArray(t, decode[map[string]any](t, body), "get A")

	status, body = a.do(t, http.MethodGet, "/api/v1/projects/"+projectID+"/issues", nil, nil)
	if status != http.StatusOK {
		t.Fatalf("list issues status = %d, body = %s", status, body)
	}
	var page struct {
		Items []map[string]any `json:"items"`
	}
	if err := json.Unmarshal(body, &page); err != nil {
		t.Fatalf("decode page: %v", err)
	}
	if len(page.Items) != 5 {
		t.Fatalf("issues = %d, want 5", len(page.Items))
	}
	for _, item := range page.Items {
		if _, ok := item["blocked_by"].([]any); !ok {
			t.Fatalf("listed issue blocked_by = %#v, want array", item["blocked_by"])
		}
		if item["id"] == blockedID {
			if ids := blockingIdentifiers(t, item); len(ids) != 2 || ids[0] != issueB["identifier"].(string) {
				t.Fatalf("listed blocked_by = %+v", item["blocked_by"])
			}
		} else {
			blockingRequireEmptyArray(t, item, "listed "+item["identifier"].(string))
		}
	}

	// Replace the full blocker set.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blockedID, map[string]any{
		"blocked_by": []string{issueC["identifier"].(string), issueB["id"].(string)},
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("replace blockers status = %d, body = %s", status, body)
	}
	patched := decode[map[string]any](t, body)
	if ids := blockingIdentifiers(t, patched); len(ids) != 2 ||
		ids[0] != issueB["identifier"].(string) || ids[1] != issueC["identifier"].(string) {
		t.Fatalf("replaced blocked_by = %+v", patched["blocked_by"])
	}

	// Omitting blocked_by leaves blockers unchanged.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blockedID, map[string]any{
		"title": "Blocked renamed",
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("title patch status = %d, body = %s", status, body)
	}
	patched = decode[map[string]any](t, body)
	if len(blockingIdentifiers(t, patched)) != 2 {
		t.Fatalf("omitted blocked_by changed blockers: %+v", patched["blocked_by"])
	}

	// Status changes preserve blockers.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blockedID+"/status", map[string]any{
		"status": "in-progress",
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("status patch status = %d, body = %s", status, body)
	}
	patched = decode[map[string]any](t, body)
	if len(blockingIdentifiers(t, patched)) != 2 {
		t.Fatalf("status change lost blockers: %+v", patched["blocked_by"])
	}

	// Clear with [].
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blockedID, map[string]any{
		"blocked_by": []string{},
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("clear array status = %d, body = %s", status, body)
	}
	blockingRequireEmptyArray(t, decode[map[string]any](t, body), "cleared []")

	// Set again, then clear with null.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blockedID, map[string]any{
		"blocked_by": []string{issueB["identifier"].(string)},
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("reset blocker status = %d, body = %s", status, body)
	}
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blockedID, map[string]any{
		"blocked_by": nil,
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("clear null status = %d, body = %s", status, body)
	}
	blockingRequireEmptyArray(t, decode[map[string]any](t, body), "cleared null")

	// Non-array blocked_by is rejected as invalid JSON.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blockedID, map[string]any{
		"blocked_by": issueB["identifier"].(string),
	}, nil)
	if status != http.StatusBadRequest {
		t.Fatalf("non-array blocked_by status = %d, body = %s", status, body)
	}
	if !json.Valid(body) {
		t.Fatalf("non-array blocked_by body is not JSON: %s", body)
	}
}

func TestIssueBlockingValidationAndAtomicity(t *testing.T) {
	a := newTestAPI(t, "")
	projectID := blockingCreateProject(t, a, "Blocking", "BLK")
	otherProjectID := blockingCreateProject(t, a, "Other", "OTH")

	issueA := blockingCreateIssue(t, a, projectID, "A", nil)
	issueB := blockingCreateIssue(t, a, projectID, "B", nil)
	issueC := blockingCreateIssue(t, a, projectID, "C", nil)
	blocked := blockingCreateIssue(t, a, projectID, "Blocked", nil)
	other := blockingCreateIssue(t, a, otherProjectID, "Other issue", nil)

	// Self block.
	status, body := a.do(t, http.MethodPatch, "/api/v1/issues/"+issueA["id"].(string), map[string]any{
		"title":      "A changed",
		"blocked_by": []string{issueA["identifier"].(string)},
	}, nil)
	if status != http.StatusUnprocessableEntity {
		t.Fatalf("self block status = %d, body = %s", status, body)
	}
	blockingRequireValidationField(t, body)

	// Missing blocker.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+issueA["id"].(string), map[string]any{
		"blocked_by": []string{"BLK-999"},
	}, nil)
	if status != http.StatusUnprocessableEntity {
		t.Fatalf("missing blocker status = %d, body = %s", status, body)
	}
	blockingRequireValidationField(t, body)

	// Cross-project blocker.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+issueA["id"].(string), map[string]any{
		"blocked_by": []string{other["identifier"].(string)},
	}, nil)
	if status != http.StatusUnprocessableEntity {
		t.Fatalf("cross-project blocker status = %d, body = %s", status, body)
	}
	blockingRequireValidationField(t, body)

	// Create validation errors also return 422 blocked_by.
	status, body = a.do(t, http.MethodPost, "/api/v1/projects/"+projectID+"/issues", map[string]any{
		"title": "Bad create", "blocked_by": []string{"BLK-999"},
	}, nil)
	if status != http.StatusUnprocessableEntity {
		t.Fatalf("create missing blocker status = %d, body = %s", status, body)
	}
	blockingRequireValidationField(t, body)

	// Direct cycle: blocked is blocked by B, then B cannot be blocked by blocked.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blocked["id"].(string), map[string]any{
		"blocked_by": []string{issueB["identifier"].(string)},
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("set blocked_by B status = %d, body = %s", status, body)
	}
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+issueB["id"].(string), map[string]any{
		"title":      "B changed",
		"blocked_by": []string{blocked["identifier"].(string)},
	}, nil)
	if status != http.StatusUnprocessableEntity {
		t.Fatalf("direct cycle status = %d, body = %s", status, body)
	}
	blockingRequireValidationField(t, body)
	status, body = a.do(t, http.MethodGet, "/api/v1/issues/"+issueB["id"].(string), nil, nil)
	if status != http.StatusOK {
		t.Fatalf("get B status = %d, body = %s", status, body)
	}
	gotB := decode[map[string]any](t, body)
	if gotB["title"] != "B" {
		t.Fatalf("failed cycle update changed title: %+v", gotB)
	}
	blockingRequireEmptyArray(t, gotB, "B after cycle")

	// Transitive cycle: blocked -> B blocked by C -> C, then C cannot be blocked by blocked.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+blocked["id"].(string), map[string]any{
		"blocked_by": []string{issueC["identifier"].(string)},
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("set blocked_by C status = %d, body = %s", status, body)
	}
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+issueC["id"].(string), map[string]any{
		"blocked_by": []string{issueB["identifier"].(string)},
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("set C blocked_by B status = %d, body = %s", status, body)
	}
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+issueA["id"].(string), map[string]any{
		"blocked_by": []string{issueB["identifier"].(string)},
	}, nil)
	if status != http.StatusOK {
		t.Fatalf("set A blocked_by B status = %d, body = %s", status, body)
	}
	// Graph: blocked -> C, C -> B, A -> B. Setting B blocked_by blocked creates a cycle.
	status, body = a.do(t, http.MethodPatch, "/api/v1/issues/"+issueB["id"].(string), map[string]any{
		"title":      "B changed",
		"blocked_by": []string{blocked["identifier"].(string)},
	}, nil)
	if status != http.StatusUnprocessableEntity {
		t.Fatalf("transitive cycle status = %d, body = %s", status, body)
	}
	blockingRequireValidationField(t, body)
	status, body = a.do(t, http.MethodGet, "/api/v1/issues/"+issueB["id"].(string), nil, nil)
	if status != http.StatusOK {
		t.Fatalf("get B after transitive status = %d, body = %s", status, body)
	}
	gotB = decode[map[string]any](t, body)
	if gotB["title"] != "B" {
		t.Fatalf("failed transitive cycle update changed title: %+v", gotB)
	}
	blockingRequireEmptyArray(t, gotB, "B after transitive cycle")

	// A was untouched by the rejected self/missing/cross-project updates.
	status, body = a.do(t, http.MethodGet, "/api/v1/issues/"+issueA["id"].(string), nil, nil)
	if status != http.StatusOK {
		t.Fatalf("get A status = %d, body = %s", status, body)
	}
	gotA := decode[map[string]any](t, body)
	if gotA["title"] != "A" {
		t.Fatalf("failed update changed A title: %+v", gotA)
	}
	if ids := blockingIdentifiers(t, gotA); len(ids) != 1 || ids[0] != issueB["identifier"].(string) {
		t.Fatalf("A blockers = %+v, want B", gotA["blocked_by"])
	}
}

func TestIssueBlockingDeleteCascadeAndIdempotency(t *testing.T) {
	a := newTestAPI(t, "")
	projectID := blockingCreateProject(t, a, "Blocking", "BLK")

	blocker := blockingCreateIssue(t, a, projectID, "Blocker", nil)
	blocked := blockingCreateIssue(t, a, projectID, "Blocked", map[string]any{
		"blocked_by": []string{blocker["identifier"].(string)},
	})
	if len(blockingIdentifiers(t, blocked)) != 1 {
		t.Fatalf("initial blocked_by = %+v", blocked["blocked_by"])
	}

	status, body := a.do(t, http.MethodDelete, "/api/v1/issues/"+blocker["id"].(string), nil, nil)
	if status != http.StatusNoContent {
		t.Fatalf("delete blocker status = %d, body = %s", status, body)
	}
	status, body = a.do(t, http.MethodGet, "/api/v1/issues/"+blocked["id"].(string), nil, nil)
	if status != http.StatusOK {
		t.Fatalf("get blocked after blocker delete status = %d, body = %s", status, body)
	}
	blockingRequireEmptyArray(t, decode[map[string]any](t, body), "blocked after blocker delete")

	child := blockingCreateIssue(t, a, projectID, "Child", map[string]any{
		"blocked_by": []string{blocked["identifier"].(string)},
	})
	if len(blockingIdentifiers(t, child)) != 1 {
		t.Fatalf("child blocked_by = %+v", child["blocked_by"])
	}
	status, body = a.do(t, http.MethodDelete, "/api/v1/issues/"+blocked["id"].(string), nil, nil)
	if status != http.StatusNoContent {
		t.Fatalf("delete blocked status = %d, body = %s", status, body)
	}
	status, body = a.do(t, http.MethodGet, "/api/v1/issues/"+child["id"].(string), nil, nil)
	if status != http.StatusOK {
		t.Fatalf("get child after blocked delete status = %d, body = %s", status, body)
	}
	blockingRequireEmptyArray(t, decode[map[string]any](t, body), "child after blocked delete")

	source := blockingCreateIssue(t, a, projectID, "Source", nil)
	headers := map[string]string{"Idempotency-Key": "blocking-idem"}
	payload := map[string]any{
		"title":      "Idempotent blocked",
		"blocked_by": []string{source["identifier"].(string)},
	}
	status, body = a.do(t, http.MethodPost, "/api/v1/projects/"+projectID+"/issues", payload, headers)
	if status != http.StatusCreated {
		t.Fatalf("idempotent create status = %d, body = %s", status, body)
	}
	first := decode[map[string]any](t, body)
	if ids := blockingIdentifiers(t, first); len(ids) != 1 || ids[0] != source["identifier"].(string) {
		t.Fatalf("idempotent create blocked_by = %+v", first["blocked_by"])
	}
	status, body = a.do(t, http.MethodPost, "/api/v1/projects/"+projectID+"/issues", payload, headers)
	if status != http.StatusCreated {
		t.Fatalf("idempotent replay status = %d, body = %s", status, body)
	}
	replayed := decode[map[string]any](t, body)
	if replayed["id"] != first["id"] {
		t.Fatalf("replayed id = %v, want %v", replayed["id"], first["id"])
	}
	if ids := blockingIdentifiers(t, replayed); len(ids) != 1 || ids[0] != source["identifier"].(string) {
		t.Fatalf("idempotent replay blocked_by = %+v", replayed["blocked_by"])
	}
}
