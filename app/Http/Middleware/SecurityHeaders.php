<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * En-tetes de durcissement HTTP sur toutes les reponses (API et pages servies).
 * Le SPA React est heberge a part : ces regles ne concernent que les documents
 * Laravel (welcome, pages de partage, retour de paiement) et les reponses JSON.
 */
class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        // Ne jamais divulguer la version de PHP (ajoute par le SAPI, pas par Symfony)
        $response->headers->remove('X-Powered-By');
        header_remove('X-Powered-By');

        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'SAMEORIGIN');
        // PrivateResponse impose 'no-referrer' sur les donnees personnelles : ne pas l'ecraser
        if (!$response->headers->has('Referrer-Policy')) {
            $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        }
        $response->headers->set('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');

        // CSP volontairement souple : les pages Blade utilisent des scripts et
        // styles inline (redirections de partage, retour de paiement, welcome).
        $response->headers->set('Content-Security-Policy', implode('; ', [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline'",
            "style-src 'self' 'unsafe-inline' https://fonts.bunny.net",
            "font-src 'self' https://fonts.bunny.net",
            "img-src 'self' data: https:",
            "connect-src 'self' https: wss:",
            "frame-ancestors 'self'",
            "base-uri 'self'",
            "form-action 'self'",
        ]));

        return $response;
    }
}
