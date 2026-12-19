<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class AdminController extends Controller
{
    public function stats()
    {
        return response()->json([
            'users' => [
                'total' => User::count(),
                'admin' => User::where('role', 'ADMIN')->count(),
                'user' => User::where('role', 'USER')->count(),
            ],
        ]);
    }

    public function users()
    {
        return response()->json([
            'users' => User::query()
                ->select(['id', 'name', 'email', 'role', 'created_at'])
                ->latest()
                ->get(),
        ]);
    }

    public function updateRole(Request $request, string $id)
    {
        $validated = $request->validate([
            'role' => ['required', Rule::in(['USER', 'ADMIN'])],
        ]);
        $user = User::findOrFail($id);
        if ((string) $request->user()->id === $id && $validated['role'] !== 'ADMIN') {
            return response()->json(['error' => 'Cannot demote your own account'], 400);
        }
        if ($user->role === 'ADMIN' && $validated['role'] !== 'ADMIN' && User::where('role', 'ADMIN')->count() <= 1) {
            return response()->json(['error' => 'Cannot demote the last administrator'], 409);
        }
        $user->role = $validated['role'];
        $user->save();
        return response()->json(['user' => $user->only(['id', 'email', 'role'])]);
    }

    public function deleteUser(Request $request, string $id)
    {
        if ((string) $request->user()->id === $id) {
            return response()->json(['error' => 'Cannot delete your own account'], 400);
        }
        $user = User::findOrFail($id);
        if ($user->role === 'ADMIN' && User::where('role', 'ADMIN')->count() <= 1) {
            return response()->json(['error' => 'Cannot delete the last administrator'], 409);
        }
        $user->delete();
        return response()->json(['message' => 'User deleted successfully']);
    }
}
