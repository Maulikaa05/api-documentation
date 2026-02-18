<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Log;

class SystemController extends Controller
{
    public function runMigrations()
    {
        try {
            Log::info('Migration started via API.');
            Artisan::call('migrate', ['--force' => true]);
            $output = Artisan::output();
            Log::info('Migration output: ' . $output);

            return response()->json([
                'message' => 'Migrations executed successfully.',
                'output' => $output,
            ], 200);
        } catch (\Throwable $e) {
            Log::error('Migration failed: ' . $e->getMessage());
            return response()->json([
                'message' => 'Migration failed.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }

    public function clearCache()
    {
        try {
            Log::info('Cache clear started via API.');
            Artisan::call('optimize:clear');
            $output = Artisan::output();
            Log::info('Cache clear output: ' . $output);

            return response()->json([
                'message' => 'Cache cleared successfully.',
                'output' => $output,
            ], 200);
        } catch (\Throwable $e) {
            Log::error('Cache clear failed: ' . $e->getMessage());
            return response()->json([
                'message' => 'Cache clear failed.',
                'error' => $e->getMessage(),
            ], 500);
        }
    }
}
