<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Services\LiveKitService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class LiveKitController extends Controller
{
    public function token(Request $request, LiveKitService $liveKit): JsonResponse
    {
        $validated = $request->validate([
            'course_id' => ['required', 'integer', 'exists:courses,id'],
        ]);

        $course = Course::query()->findOrFail($validated['course_id']);

        $this->authorize('stream', $course);

        if (! $request->user()->is_admin) {
            $enr = \App\Models\Enrollment::query()
                ->where('user_id', $request->user()->id)->where('course_id', $course->id)->with('course')->first();
            if ($enr !== null && ($d = \App\Services\EnrollmentBalance::denial($enr, $request->user()))) {
                return response()->json($d, 403);
            }
        }

        if (! $request->user()->is_admin && $course->isEnded() && ! $course->allowsAfterEnd('practice')) {
            return response()->json([
                'message' => 'Cette formation est terminée.',
                'code' => 'course_ended',
            ], 403);
        }

        if ($course->livekit_room === null || $course->livekit_room === '') {
            return response()->json([
                'message' => 'Aucune session en direct n\'est configurée pour cette formation.',
            ], 422);
        }

        $user = $request->user();

        if (! $user->is_admin && ! (bool) $course->is_live) {
            return response()->json(["message" => __("live.not_started")], 409);
        }

        try {
            $data = $liveKit->createRoomToken(
                $course->livekit_room,
                'user-'.$user->id,
                3600,
                ((bool) $user->is_admin || (bool) $course->meeting_mode),
                $user->name,
                json_encode(['role' => $user->is_admin ? 'host' : 'student']),
            );
        } catch (\RuntimeException $exception) {
            Log::warning('LiveKit indisponible: '.$exception->getMessage());

            return response()->json([
                'message' => 'La visioconférence est temporairement indisponible. Veuillez réessayer plus tard.',
            ], 503);
        }

        return response()->json(["data" => $data + ["can_publish" => ((bool) $user->is_admin || (bool) $course->meeting_mode), "is_host" => (bool) $user->is_admin]]);
    }
}