<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\AiTranslator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/** Traduction FR -> EN des textes produit (bouton "Traduire" du formulaire produit). */
class TranslateController extends Controller
{
    public function product(Request $request, AiTranslator $translator): JsonResponse
    {
        $this->authorize('create', \App\Models\Product::class);

        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:500'],
            'description' => ['nullable', 'string', 'max:30000'],
            'specs' => ['nullable', 'string', 'max:10000'],
            'delivery_info' => ['nullable', 'string', 'max:10000'],
        ]);

        $fields = array_filter($data, fn ($v) => is_string($v) && trim($v) !== '');
        if ($fields === []) {
            throw ValidationException::withMessages(['fields' => 'Renseigne d’abord le texte en français à traduire.']);
        }

        return response()->json(['data' => $translator->toEnglish($fields)]);
    }
}
