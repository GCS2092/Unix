<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\LiveSession;
use App\Notifications\LiveSessionNotification;
use App\Services\ActivityLogger;
use App\Services\LiveAudience;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class LiveSessionController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $courseId = $request->integer('course_id');

        $query = LiveSession::query()
            ->with('course:id,title')
            ->where('starts_at', '>=', now()->subHours(2))
            ->orderBy('starts_at')
            ->limit(100);

        $query->whereIn('course_id', Course::query()->managedBy($request->user())->select('id'));

        if ($courseId) {
            $query->where('course_id', $courseId);
        }

        $rows = $query->get()->map(fn (LiveSession $s) => [
            'id' => $s->id,
            'course_id' => $s->course_id,
            'course_title' => (string) ($s->course?->title ?? ''),
            'title' => $s->title,
            'starts_at' => $s->starts_at->toIso8601String(),
            'ends_at' => $s->ends_at?->toIso8601String(),
            'status' => $s->status(),
            'note' => $s->note,
        ])->values();

        return response()->json(['data' => $rows]);
    }

    public function store(Request $request, ActivityLogger $activity): JsonResponse
    {
        $data = $request->validate([
            'course_id' => ['required', 'integer', 'exists:courses,id'],
            'title' => ['nullable', 'string', 'max:120'],
            'starts_at' => ['required', 'date', 'after:now'],
            'ends_at' => ['nullable', 'date', 'after:starts_at'],
            'note' => ['nullable', 'string', 'max:500'],
            'notify' => ['sometimes', 'boolean'],
        ]);

        $course = Course::query()->findOrFail($data['course_id']);
        abort_unless($course->canBeManagedBy($request->user()), 403);

        $session = LiveSession::query()->create([
            'course_id' => $course->id,
            'title' => $data['title'] ?? null,
            'starts_at' => Carbon::parse($data['starts_at']),
            'ends_at' => isset($data['ends_at']) && $data['ends_at'] !== null ? Carbon::parse($data['ends_at']) : null,
            'note' => $data['note'] ?? null,
            'created_by' => $request->user()->id,
        ]);

        $notified = ($data['notify'] ?? false) ? $this->announce($course, $session, $request, false) : 0;

        $activity->log($request->user(), 'live.session_planned', $course, ['session_id' => $session->id, 'notified' => $notified]);

        return response()->json(['data' => ['id' => $session->id, 'notified' => $notified]]);
    }

    public function update(Request $request, int $id, ActivityLogger $activity): JsonResponse
    {
        $session = LiveSession::query()->with('course')->findOrFail($id);
        $course = $session->course;
        abort_unless($course ? $course->canBeManagedBy($request->user()) : ! $request->user()->isInstructorOnly(), 403);

        $data = $request->validate([
            'title' => ['nullable', 'string', 'max:120'],
            'starts_at' => ['required', 'date'],
            'ends_at' => ['nullable', 'date'],
            'note' => ['nullable', 'string', 'max:500'],
            'notify' => ['sometimes', 'boolean'],
        ]);

        $startsAt = Carbon::parse($data['starts_at']);
        $timeChanged = $startsAt->timestamp !== $session->starts_at->timestamp;

        // La date ne doit etre dans le futur que si elle change (on peut corriger le titre d'une seance en cours)
        if ($timeChanged && $startsAt->lte(now())) {
            throw ValidationException::withMessages(['starts_at' => 'La nouvelle date doit être dans le futur.']);
        }

        $endsAt = array_key_exists('ends_at', $data) && $data['ends_at'] !== null
            ? Carbon::parse($data['ends_at'])
            : null;
        if ($endsAt !== null && $endsAt->lte($startsAt)) {
            throw ValidationException::withMessages(['ends_at' => 'La fin doit être après le début de la séance.']);
        }

        $session->fill([
            'title' => $data['title'] ?? null,
            'starts_at' => $startsAt,
            'ends_at' => array_key_exists('ends_at', $data) ? $endsAt : $session->ends_at,
            'note' => $data['note'] ?? null,
        ]);
        if ($timeChanged) {
            $session->reminded_at = null; // le rappel 15 min avant doit repartir pour la nouvelle heure
        }
        $session->save();

        $notified = 0;
        if ($timeChanged && ($data['notify'] ?? false) && $course !== null) {
            $notified = $this->announce($course, $session, $request, true);
        }

        if ($course !== null) {
            $activity->log($request->user(), 'live.session_updated', $course, [
                'session_id' => $session->id,
                'rescheduled' => $timeChanged,
                'notified' => $notified,
            ]);
        }

        return response()->json(['data' => ['id' => $session->id, 'notified' => $notified, 'rescheduled' => $timeChanged]]);
    }

    private function announce(Course $course, LiveSession $session, Request $request, bool $rescheduled): int
    {
        if ($course->invite_token === null) {
            $course->forceFill(['invite_token' => Str::random(40)])->save();
        }

        $base = rtrim((string) config('app.frontend_url', config('app.url')), '/');
        $notified = 0;

        foreach (LiveAudience::recipients($course, (int) $request->user()->id) as $r) {
            try {
                $r['user']->notify(new LiveSessionNotification(
                    $course->id,
                    (string) $course->title,
                    $r['path'],
                    $base.$r['path'],
                    $session->starts_at->toIso8601String(),
                    $session->title,
                    $session->note,
                    false,
                    $rescheduled,
                ));
                $notified++;
            } catch (\Throwable $e) {
                Log::warning('Annonce de seance echouee (user '.$r['user']->id.') : '.$e->getMessage());
            }
        }

        return $notified;
    }

    public function destroy(Request $request, int $id, ActivityLogger $activity): JsonResponse
    {
        $session = LiveSession::query()->with('course')->findOrFail($id);
        $course = $session->course;
        abort_unless($course ? $course->canBeManagedBy($request->user()) : ! $request->user()->isInstructorOnly(), 403);
        $session->delete();

        if ($course !== null) {
            $activity->log($request->user(), 'live.session_deleted', $course, ['session_id' => $id]);
        }

        return response()->json(['data' => ['id' => $id]]);
    }
}


