<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function register(Request $request)
    {
        try {
            // Validate user input
            $validated = $request->validate([
                'name' => 'required|string|max:40',
                'mobile' => 'required|string|max:20',
                'email' => 'required|string',
            ]);

            // Create user
            $user = User::create([
                'mobile' => $validated['mobile'],
                'name' => $validated['name'],
                'email' => $validated['email'],
                'password' => bcrypt('defaultpassword'),
            ]);

            return response()->json([
                'message' => 'User registered successfully',
                'user' => $user,
                'token' => Auth::login($user)
            ], 201);

        } catch (ValidationException $e) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $e->errors()
            ], 422);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Something went wrong during registration',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    public function login(Request $request)
    {
        $request->validate([
            'mobile' => 'required',
        ]);

        $user = User::where('mobile', $request->mobile)->first();

        if (!$user) {
            return response()->json([
                'message' => 'User not found.',
            ], 404);
        }

        // Generate and save OTP
        $otp = rand(100000, 999999);
        $user->otp = $otp;
        $user->otp_expires_at = Carbon::now()->addMinutes(5);
        $user->save();

        // Attempt to send OTP via WhatsApp template message
        try {
            $apiVersion = env('WHATSAPP_API_VERSION', 'v24.0');
            $phoneNumberId = env('WHATSAPP_PHONE_NUMBER_ID');
            $accessToken = env('WHATSAPP_TOKEN');

            if ($phoneNumberId && $accessToken) {
                $url = "https://graph.facebook.com/{$apiVersion}/{$phoneNumberId}/messages";

                // Normalize receiver number to include country code if missing (default to 91)
                $rawMobile = preg_replace('/[^0-9]/', '', (string) $user->mobile);
                if (strpos($rawMobile, '91') === 0) {
                    $toNumber = $rawMobile;
                } elseif (strlen($rawMobile) === 10) {
                    $toNumber = '91' . $rawMobile;
                } else {
                    $toNumber = $rawMobile;
                }

                $payload = [
                    'messaging_product' => 'whatsapp',
                    'to' => $toNumber,
                    'type' => 'template',
                    'template' => [
                        'name' => 'otp_login',
                        'language' => ['code' => 'en'],
                        'components' => [
                            [
                                'type' => 'body',
                                'parameters' => [
                                    ['type' => 'text', 'text' => (string) $otp],
                                ],
                            ],
                            [
                                'type' => 'button',
                                'sub_type' => 'url',
                                'index' => '0',
                                'parameters' => [
                                    ['type' => 'text', 'text' => (string) $otp],
                                ],
                            ],
                        ],
                    ],
                ];

                $response = Http::withToken($accessToken)
                    ->acceptJson()
                    ->post($url, $payload);

                if (!$response->successful()) {
                    Log::warning('WhatsApp OTP send failed', [
                        'status' => $response->status(),
                        'body' => $response->body(),
                    ]);
                }
            } else {
                Log::info('WhatsApp credentials missing; skipping WhatsApp send.');
            }
        } catch (\Throwable $e) {
            Log::error('Error sending WhatsApp OTP', [
                'error' => $e->getMessage(),
            ]);
        }

        return response()->json([
            'message' => 'OTP sent successfully',
            'otp' => null,
        ]);
    }

    public function verifyOtp(Request $request)
    {
        $request->validate([
            'mobile' => 'required',
            'otp' => 'required',
        ]);

        $user = User::where('mobile', $request->mobile)->first();

        if (!$user || $user->otp !== $request->otp) {
            return response()->json(['message' => 'Invalid OTP'], 401);
        }

        if (Carbon::now()->gt(Carbon::parse($user->otp_expires_at))) {
            return response()->json(['message' => 'OTP expired'], 403);
        }

        // Clear OTP after verification
        $user->otp = null;
        $user->otp_expires_at = null;
        $user->save();

        // Login user and return token
        $token = Auth::login($user);

        return response()->json([
            'message' => 'OTP verified, login successful',
            'token' => $token,
            'user' => $user,
            'role' => $user->role,
            'is_terms_accepted' => (bool) $user->is_terms_accepted,
        ]);
    }

    public function acceptTerms(Request $request)
    {
        /** @var \App\Models\User $user */
        $user = Auth::user();

        $user->is_terms_accepted = true;
        $user->terms_accepted_at = now();
        $user->save();

        return response()->json([
            'message' => 'Terms and conditions accepted successfully',
            'user' => $user,
        ]);
    }

    public function refreshWhatsappAccessToken(Request $request)
    {
        $shortLivedToken = $request->query('token', env('WHATSAPP_TOKEN'));
        $appId = env('FACEBOOK_APP_ID');
        $appSecret = env('FACEBOOK_APP_SECRET');
        $apiVersion = env('WHATSAPP_API_VERSION', 'v23.0');
        $shouldSave = filter_var($request->query('save'), FILTER_VALIDATE_BOOLEAN);

        if (!$shortLivedToken || !$appId || !$appSecret) {
            return response()->json([
                'message' => 'Missing required configuration or token',
            ], 422);
        }

        try {
            $url = "https://graph.facebook.com/{$apiVersion}/oauth/access_token";
            $response = Http::acceptJson()->get($url, [
                'grant_type' => 'fb_exchange_token',
                'client_id' => $appId,
                'client_secret' => $appSecret,
                'fb_exchange_token' => $shortLivedToken,
            ]);

            if (!$response->successful()) {
                return response()->json([
                    'message' => 'Failed to refresh access token',
                    'status' => $response->status(),
                    'error' => $response->json(),
                ], $response->status());
            }

            $data = $response->json();

            if ($shouldSave && isset($data['access_token'])) {
                $saved = $this->writeEnvValues([
                    'WHATSAPP_TOKEN' => $data['access_token'],
                    // Facebook often returns expires_in (seconds). Persist if present.
                    'WHATSAPP_TOKEN_EXPIRES_IN' => isset($data['expires_in']) ? (string) $data['expires_in'] : null,
                ]);

                if (!$saved) {
                    return response()->json([
                        'message' => 'Token refreshed, but failed to persist to .env',
                        'data' => $data,
                    ], 200);
                }
            }

            return response()->json($data);
        } catch (\Throwable $e) {
            Log::error('Error refreshing WhatsApp access token', [
                'error' => $e->getMessage(),
            ]);
            return response()->json([
                'message' => 'Unexpected error while refreshing token',
            ], 500);
        }
    }

    private function writeEnvValues(array $keyValuePairs): bool
    {
        try {
            $envPath = base_path('.env');
            if (!file_exists($envPath) || !is_writable($envPath)) {
                return false;
            }

            $contents = file_get_contents($envPath);
            if ($contents === false) {
                return false;
            }

            foreach ($keyValuePairs as $key => $value) {
                if ($value === null) {
                    continue;
                }

                $escaped = str_replace(['\\', '$'], ['\\\\', '\\$'], $value);
                $pattern = "/^{$key}=.*$/m";
                if (preg_match($pattern, $contents)) {
                    $contents = preg_replace($pattern, "{$key}={$escaped}", $contents);
                } else {
                    $contents .= "\n{$key}={$escaped}";
                }
            }

            return file_put_contents($envPath, $contents) !== false;
        } catch (\Throwable $e) {
            Log::error('Failed writing to .env', ['error' => $e->getMessage()]);
            return false;
        }
    }



    public function logout()
    {
        Auth::logout();
        return response()->json(['message' => 'Successfully logged out']);
    }

    public function refresh()
    {
        return response()->json([
            'token' => Auth::refresh(),
        ]);
    }

    public function userProfile()
    {
        return response()->json(Auth::user());
    }
}
