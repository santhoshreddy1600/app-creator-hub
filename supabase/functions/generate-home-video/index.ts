import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const OPENAI_API_URL = "https://api.openai.com/v1/videos/generations";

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

    const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
    if (!OPENAI_API_KEY) {
      console.error("OPENAI_API_KEY not configured");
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

    // Define individual room videos to generate (8 seconds each)
    const roomVideos: { name: string; prompt: string }[] = [
      {
        name: "living_room",
        prompt:
          "Cinematic 8-second video walkthrough of a modern Indian living room interior. Spacious room with comfortable sofa set, center table, TV unit with television, decorative wall art, large windows with curtains, natural light streaming in. Polished vitrified tile flooring, painted walls in elegant neutral colors, ceiling fan, false ceiling with recessed lights. Smooth cinematic camera dolly movement through the space. Professional real estate video quality, 4K, photorealistic.",
      },
      {
        name: "kitchen",
        prompt:
          "Cinematic 8-second video walkthrough of a modern Indian modular kitchen interior. L-shaped granite countertops, wooden cabinets, stainless steel chimney above gas stove, refrigerator space, sink with modern fittings, tile backsplash, under-cabinet lighting. Clean organized cooking space. Smooth cinematic camera movement gliding through the kitchen. Professional real estate video quality, 4K, photorealistic.",
      },
      {
        name: "master_bedroom",
        prompt:
          "Cinematic 8-second video walkthrough of a modern Indian master bedroom interior. King-size bed with elegant headboard, matching bedside tables with lamps, large wooden wardrobe with mirror, dressing area, window with flowing curtains, AC unit, ceiling fan. Polished flooring, painted walls in calming colors. Smooth cinematic camera dolly movement. Professional real estate video quality, 4K, photorealistic.",
      },
      {
        name: "bathroom",
        prompt:
          "Cinematic 8-second video walkthrough of a modern Indian bathroom interior. Wall-mounted vanity with large mirror and LED lights, ceramic wash basin, glass-enclosed shower area, modern WC, wall tiles in neutral tones, geyser unit, towel rack, exhaust fan. Clean, bright and luxurious. Smooth cinematic camera movement. Professional real estate video quality, 4K, photorealistic.",
      },
    ];

    // Add additional bedrooms if BHK > 1
    if (bhk > 1) {
      roomVideos.push({
        name: "bedroom_2",
        prompt:
          "Cinematic 8-second video walkthrough of a modern Indian bedroom interior. Double bed with stylish headboard, wardrobe, study desk with chair near window, bedside table with lamp, window with curtains, ceiling fan. Polished flooring, painted walls in light peaceful colors. Smooth cinematic camera dolly movement. Professional real estate video quality, 4K, photorealistic.",
      });
    }

    // Add second floor if floors > 1
    if (floors > 1) {
      roomVideos.push({
        name: "second_floor",
        prompt:
          "Cinematic 8-second video walkthrough of a modern Indian home second floor interior. Elegant staircase with decorative railing leading up, spacious landing area with artwork, corridor with doors to rooms, window at landing with natural light. Polished flooring, painted walls. Smooth cinematic camera movement ascending the stairs. Professional real estate video quality, 4K, photorealistic.",
      });
    }

    console.log(`Generating ${roomVideos.length} individual room videos with Sora 2 (8 seconds each)...`);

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

    // Function to generate a single room video using Sora 2
    type RoomVideoResult =
      | { ok: true; name: string; url: string }
      | { ok: false; status: number; message: string };

    async function generateRoomVideo(
      room: { name: string; prompt: string },
      apiKey: string,
    ): Promise<RoomVideoResult> {
      console.log(`Starting Sora 2 video generation for: ${room.name}`);

      try {
        // Call Sora 2 API to generate video
        const soraResponse = await fetch(OPENAI_API_URL, {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${apiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "sora-2",
            prompt: room.prompt,
            duration: 8,
            resolution: "720p",
            aspect_ratio: "16:9",
          }),
        });

        if (!soraResponse.ok) {
          const errorText = await soraResponse.text();
          console.error(`Sora 2 API error for ${room.name}:`, errorText);

          // Surface quota/rate-limit clearly to the caller
          if (soraResponse.status === 429 || errorText.includes("rate_limit")) {
            return {
              ok: false,
              status: 429,
              message:
                "Video generation quota exceeded. Please wait a while and retry, or increase the API quota/billing for the video provider.",
            };
          }

          if (soraResponse.status === 402 || errorText.includes("insufficient_quota")) {
            return {
              ok: false,
              status: 402,
              message: "Insufficient API credits. Please add funds to your OpenAI account.",
            };
          }

          return {
            ok: false,
            status: soraResponse.status,
            message: `Video generation failed: ${errorText}`,
          };
        }

        const soraData = await soraResponse.json();
        console.log(`Sora 2 response for ${room.name}:`, JSON.stringify(soraData));

        // Get video URL from response
        const videoUrl = soraData.data?.[0]?.url || soraData.url;

        if (!videoUrl) {
          console.error(`No video URL in Sora 2 response for ${room.name}`);
          return { ok: false, status: 500, message: "Video generation did not return a video URL." };
        }

        // Download video from Sora 2
        console.log(`Downloading video for ${room.name} from Sora 2...`);
        const videoDownloadResponse = await fetch(videoUrl);

        if (!videoDownloadResponse.ok) {
          console.error(`Failed to download ${room.name} video`);
          return { ok: false, status: 502, message: "Failed to download generated video." };
        }

        const videoBlob = await videoDownloadResponse.blob();
        const fileName = `${planId}-${room.name}-${Date.now()}.mp4`;

        // Upload to Supabase storage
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

      } catch (error) {
        console.error(`Error generating ${room.name} video:`, error);
        return {
          ok: false,
          status: 500,
          message: error instanceof Error ? error.message : "Unknown error during video generation",
        };
      }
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

          const result = await generateRoomVideo(room, OPENAI_API_KEY);

          if (result.ok) {
            generatedVideos.push({ name: result.name, url: result.url });
            completedRoomNames.push(result.name);
            console.log(`✓ ${room.name} completed (${completedRoomNames.length}/${roomVideos.length})`);

            // Update progress with newly completed video
            await updateProgress("generating", null, completedRoomNames, undefined, generatedVideos);
            continue;
          }

          if (result.status === 429 || result.status === 402) {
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

        console.log(`Successfully generated ${generatedVideos.length} room videos with Sora 2`);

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
              model: "sora-2",
            }),
          })
          .eq("id", planId);

        console.log("All room videos generated successfully with Sora 2");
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
    // @ts-ignore - EdgeRuntime is available in the runtime
    EdgeRuntime.waitUntil(generationTask());

    return new Response(JSON.stringify({ started: true, planId, model: "sora-2" }), {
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
