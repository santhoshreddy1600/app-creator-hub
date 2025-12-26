import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { planId, sqft, bhk, facing, width, length, floors, floorConfigurations, vasthuConfig } = await req.json();

    console.log("Received request for home video generation:", { planId, sqft, bhk, facing, floors });

    // Validate input
    if (!planId || !sqft || !bhk || !facing) {
      return new Response(
        JSON.stringify({ error: "Missing required fields" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const VEO_API_KEY = Deno.env.get("VEO3_API_KEY") ?? Deno.env.get("GEMINI_API_KEY");
    if (!VEO_API_KEY) {
      console.error("VEO3_API_KEY/GEMINI_API_KEY not configured");
      return new Response(
        JSON.stringify({ error: "Video generation service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    // Get plan details from database
    const { data: planData, error: planError } = await supabase
      .from("architect_plans")
      .select("*")
      .eq("id", planId)
      .single();

    if (planError || !planData) {
      console.error("Error fetching plan:", planError);
      return new Response(
        JSON.stringify({ error: "Plan not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Build room list based on house specifications
    // (we currently generate a set of standard interior room tours)

    // Define individual room videos to generate (8 seconds each)
    const roomVideos: { name: string; prompt: string }[] = [
      {
        name: "living_room",
        prompt:
          "8-second video walkthrough of a modern Indian living room interior. Spacious room with comfortable sofa set, center table, TV unit with television, decorative wall art, large windows with curtains, natural light. Polished vitrified tile flooring, painted walls in elegant neutral colors, ceiling fan, false ceiling with recessed lights. Smooth cinematic camera movement. Professional real estate video quality.",
      },
      {
        name: "kitchen",
        prompt:
          "8-second video walkthrough of a modern Indian modular kitchen interior. L-shaped countertops with granite top, wooden cabinets, stainless steel chimney, gas stove area, refrigerator space, sink with modern fittings, tile backsplash, under-cabinet lighting. Clean organized space. Smooth cinematic camera movement. Professional real estate video quality.",
      },
      {
        name: "master_bedroom",
        prompt:
          "8-second video walkthrough of a modern Indian master bedroom interior. King-size bed with headboard, matching bedside tables with lamps, large wooden wardrobe with mirror, dressing area, window with curtains, AC unit on wall, ceiling fan. Polished flooring, painted walls. Smooth cinematic camera movement. Professional real estate video quality.",
      },
      {
        name: "bathroom",
        prompt:
          "8-second video walkthrough of a modern Indian bathroom interior. Wall-mounted vanity with mirror and lights, ceramic wash basin, shower area with glass partition, modern WC, wall tiles in neutral colors, geyser unit, towel rack, exhaust fan. Clean and bright. Smooth cinematic camera movement. Professional real estate video quality.",
      },
    ];

    // Add additional bedrooms if BHK > 1
    if (bhk > 1) {
      roomVideos.push({
        name: "bedroom_2",
        prompt:
          "8-second video walkthrough of a modern Indian bedroom interior. Double bed with headboard, wardrobe, study desk with chair near window, bedside table, window with curtains, ceiling fan. Polished flooring, painted walls in light colors. Smooth cinematic camera movement. Professional real estate video quality.",
      });
    }

    // Add second floor if floors > 1
    if (floors > 1) {
      roomVideos.push({
        name: "second_floor",
        prompt:
          "8-second video walkthrough of a modern Indian home second floor interior. Show staircase with elegant railing leading up, landing area with decorative elements, corridor with doors to rooms, window at landing with natural light. Polished flooring, painted walls. Smooth cinematic camera movement. Professional real estate video quality.",
      });
    }

    console.log(`Generating ${roomVideos.length} individual room videos (8 seconds each)...`);

    // Helper to update progress in database
    async function updateProgress(
      status: string,
      currentRoom: string | null,
      completedRooms: string[],
      error?: string,
      completedVideos?: { name: string; url: string }[],
    ) {
      await supabase
        .from("architect_plans")
        .update({
          ai_generated_file: JSON.stringify({
            type: "video_progress",
            status,
            currentRoom,
            completedRooms,
            completedVideos: completedVideos || [],
            totalRooms: roomVideos.map((r) => r.name),
            error,
            updatedAt: new Date().toISOString(),
          }),
        })
        .eq("id", planId);
    }

    // Function to generate a single room video
    type RoomVideoResult =
      | { ok: true; name: string; url: string }
      | { ok: false; status: number; message: string };

    async function generateRoomVideo(
      room: { name: string; prompt: string },
      apiKey: string,
    ): Promise<RoomVideoResult> {
      console.log(`Starting video generation for: ${room.name}`);

      const veoResponse = await fetch(
        `${GEMINI_BASE_URL}/models/veo-3.1-generate-preview:predictLongRunning`,
        {
          method: "POST",
          headers: {
            "x-goog-api-key": apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            instances: [{ prompt: room.prompt }],
            parameters: {
              aspectRatio: "16:9",
              sampleCount: 1,
              durationSeconds: 8,
            },
          }),
        },
      );

      if (!veoResponse.ok) {
        const errorText = await veoResponse.text();
        console.error(`Veo API error for ${room.name}:`, errorText);

        // Surface quota/rate-limit clearly to the caller
        if (veoResponse.status === 429 || errorText.includes("RESOURCE_EXHAUSTED")) {
          return {
            ok: false,
            status: 429,
            message:
              "Video generation quota exceeded. Please wait a while and retry, or increase the API quota/billing for the video provider.",
          };
        }

        return {
          ok: false,
          status: veoResponse.status,
          message: "Video generation failed to start for this room.",
        };
      }

      const veoData = await veoResponse.json();
      const operationName = veoData.name;

      if (!operationName) {
        console.error(`No operation name for ${room.name}`);
        return { ok: false, status: 500, message: "Video generation did not return an operation id." };
      }

      // Poll for completion
      const maxAttempts = 60; // 5 minutes max per video
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        await new Promise((resolve) => setTimeout(resolve, 5000));

        const statusResponse = await fetch(`${GEMINI_BASE_URL}/${operationName}`, {
          headers: { "x-goog-api-key": apiKey },
        });

        if (!statusResponse.ok) continue;

        const statusData = await statusResponse.json();

        if (statusData.done === true) {
          const generatedSamples = statusData.response?.generateVideoResponse?.generatedSamples;
          if (generatedSamples?.[0]?.video?.uri) {
            const googleVideoUrl = generatedSamples[0].video.uri;

            // Download video
            const videoDownloadResponse = await fetch(googleVideoUrl, {
              headers: { "x-goog-api-key": apiKey },
            });

            if (!videoDownloadResponse.ok) {
              console.error(`Failed to download ${room.name} video`);
              return { ok: false, status: 502, message: "Failed to download generated video." };
            }

            const videoBlob = await videoDownloadResponse.blob();
            const fileName = `${planId}-${room.name}-${Date.now()}.mp4`;

            // Upload to storage
            const { error: uploadError } = await supabase.storage
              .from("home-videos")
              .upload(fileName, videoBlob, {
                contentType: "video/mp4",
                upsert: true,
              });

            if (uploadError) {
              console.error(`Failed to upload ${room.name} video:`, uploadError);
              return { ok: false, status: 500, message: "Failed to upload generated video." };
            }

            const { data: publicUrlData } = supabase.storage.from("home-videos").getPublicUrl(fileName);

            console.log(`${room.name} video completed:`, publicUrlData.publicUrl);
            return { ok: true, name: room.name, url: publicUrlData.publicUrl };
          }

          if (statusData.error) {
            console.error(`${room.name} generation failed:`, statusData.error);
            return { ok: false, status: 500, message: "Video generation failed during processing." };
          }
        }
      }

      console.error(`${room.name} video timed out`);
      return { ok: false, status: 504, message: "Video generation timed out." };
    }

    const generationTask = async () => {
      try {
        // Generate all room videos sequentially (to avoid rate limits)
        const generatedVideos: { name: string; url: string }[] = [];
        const completedRoomNames: string[] = [];
        let rateLimitMessage: string | null = null;

        // Set initial progress so UI immediately shows the list
        await updateProgress("generating", roomVideos[0]?.name ?? null, [], undefined, []);

        for (const room of roomVideos) {
          // Update progress: starting this room (include completed videos)
          await updateProgress("generating", room.name, completedRoomNames, undefined, generatedVideos);

          const result = await generateRoomVideo(room, VEO_API_KEY);

          if (result.ok) {
            generatedVideos.push({ name: result.name, url: result.url });
            completedRoomNames.push(result.name);
            console.log(`✓ ${room.name} completed (${completedRoomNames.length}/${roomVideos.length})`);

            // Update progress with newly completed video
            await updateProgress("generating", null, completedRoomNames, undefined, generatedVideos);
            continue;
          }

          if (result.status === 429) {
            rateLimitMessage = result.message;
            await updateProgress("rate_limited", room.name, completedRoomNames, rateLimitMessage, generatedVideos);
            // Keep payment_status approved so admin can retry later
            await supabase.from("architect_plans").update({ payment_status: "approved" }).eq("id", planId);
            return;
          }

          // For non-rate-limit errors, mark as failed
          console.error(`✗ Room ${room.name} failed:`, result.message);
          await updateProgress("failed", room.name, completedRoomNames, result.message, generatedVideos);
          await supabase
            .from("architect_plans")
            .update({ payment_status: "failed" })
            .eq("id", planId);
          return;
        }

        if (generatedVideos.length === 0) {
          console.error("No videos were generated successfully");
          await supabase
            .from("architect_plans")
            .update({
              payment_status: "failed",
              ai_generated_file: JSON.stringify({ error: "Failed to generate room videos" }),
            })
            .eq("id", planId);
          return;
        }

        console.log(`Successfully generated ${generatedVideos.length} room videos`);

        // Update the plan with all video URLs
        await supabase
          .from("architect_plans")
          .update({
            payment_status: "completed",
            ai_generated_file: JSON.stringify({
              videos: generatedVideos,
              type: "home_video_collection",
              totalVideos: generatedVideos.length,
              generatedAt: new Date().toISOString(),
            }),
          })
          .eq("id", planId);

        console.log("All room videos generated successfully");
      } catch (error: unknown) {
        console.error("Background generationTask error:", error);
        const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
        await supabase
          .from("architect_plans")
          .update({
            payment_status: "failed",
            ai_generated_file: JSON.stringify({ error: errorMessage }),
          })
          .eq("id", planId);
      }
    };

    // Run generation in the background so the client call returns immediately
    // (prevents "Failed to fetch" caused by long-running requests)
    // @ts-ignore - EdgeRuntime is available in the runtime
    EdgeRuntime.waitUntil(generationTask());

    return new Response(JSON.stringify({ started: true, planId }), {
      status: 202,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error: unknown) {
    console.error("Error in generate-home-video:", error);
    const errorMessage = error instanceof Error ? error.message : "Unknown error occurred";
    return new Response(
      JSON.stringify({ error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
