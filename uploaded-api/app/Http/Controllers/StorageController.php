<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;

class StorageController extends Controller
{
    /**
     * Create a symbolic link from "public/storage" to "storage/app/public"
     *
     * @return \Illuminate\Http\JsonResponse
     */
    public function createLink()
    {
        if (file_exists(public_path('storage'))) {
            return response()->json([
                'message' => 'The "public/storage" link already exists.',
                'status' => 'error'
            ], 400);
        }

        try {
            app('files')->link(
                storage_path('app/public'),
                public_path('storage')
            );

            return response()->json([
                'message' => 'The [public/storage] link has been connected to [storage/app/public].',
                'status' => 'success'
            ], 200);
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Failed to create storage link: ' . $e->getMessage(),
                'status' => 'error'
            ], 500);
        }
    }
}
