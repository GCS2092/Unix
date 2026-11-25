<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

class LiveSession extends Model
{
    protected $fillable = ['course_id', 'title', 'starts_at', 'ends_at', 'note', 'reminded_at', 'created_by'];

    protected function casts(): array
    {
        return [
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'reminded_at' => 'datetime',
        ];
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class);
    }

    /** Fin effective : fin saisie, sinon 2 h apres le debut (duree usuelle d'une reunion). */
    public function effectiveEndsAt(): ?Carbon
    {
        return $this->ends_at ?? $this->starts_at?->copy()->addHours(2);
    }

    public function status(): string
    {
        $end = $this->effectiveEndsAt();
        if ($end !== null && now()->greaterThan($end)) {
            return 'finished';
        }

        return $this->starts_at !== null && $this->starts_at->isFuture() ? 'upcoming' : 'ongoing';
    }
}
