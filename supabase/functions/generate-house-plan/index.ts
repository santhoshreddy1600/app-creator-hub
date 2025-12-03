import { serve } from "https://deno.land/std@0.170.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { planId, sqft, bhk, facing, width, length, floors } = await req.json();
    
    // Validate inputs
    if (!planId || typeof planId !== 'string') {
      return new Response(
        JSON.stringify({ error: "Invalid plan ID", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!sqft || typeof sqft !== 'number' || sqft < 100 || sqft > 10000) {
      return new Response(
        JSON.stringify({ error: "Square feet must be between 100 and 10,000", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!bhk || typeof bhk !== 'number' || bhk < 1 || bhk > 10) {
      return new Response(
        JSON.stringify({ error: "BHK must be between 1 and 10", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const validFacings = ['north', 'south', 'east', 'west', 'northeast', 'northwest', 'southeast', 'southwest'];
    if (!facing || !validFacings.includes(facing.toLowerCase())) {
      return new Response(
        JSON.stringify({ error: "Invalid facing direction", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!floors || typeof floors !== 'number' || floors < 1 || floors > 5) {
      return new Response(
        JSON.stringify({ error: "Floors must be between 1 and 5", success: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    const apiKey = Deno.env.get("FREEPIK_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "Freepik API key not configured", success: false }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );
    
    // Calculate area per floor
    const areaPerFloor = Math.round(sqft / floors);
    
    // Define floor names
    const floorNames = ['Ground Floor', 'First Floor', 'Second Floor', 'Third Floor', 'Fourth Floor'];
    
    // Calculate bedroom distribution across all floors
    const calculateBedroomDistribution = (totalBhk: number, totalFloors: number) => {
      const distribution: number[] = [];
      
      if (totalFloors === 1) {
        distribution.push(totalBhk);
        return distribution;
      }
      
      const groundFloorBedrooms = totalBhk >= 4 ? 1 : 0;
      distribution.push(groundFloorBedrooms);
      
      const remainingBedrooms = totalBhk - groundFloorBedrooms;
      const upperFloors = totalFloors - 1;
      const basePerFloor = Math.floor(remainingBedrooms / upperFloors);
      const extraBedrooms = remainingBedrooms % upperFloors;
      
      for (let i = 0; i < upperFloors; i++) {
        const bedroomsForFloor = basePerFloor + (i < extraBedrooms ? 1 : 0);
        distribution.push(Math.max(1, bedroomsForFloor));
      }
      
      return distribution;
    };
    
    const bedroomDistribution = calculateBedroomDistribution(bhk, floors);
    console.log(`BHK Distribution across ${floors} floors:`, bedroomDistribution);

    const getRoomDistribution = (totalBhk: number, totalFloors: number, floorIndex: number) => {
      const bedroomsForThisFloor = bedroomDistribution[floorIndex];
      
      if (totalFloors === 1) {
        return {
          bedrooms: totalBhk,
          hasKitchen: true,
          hasLivingRoom: true,
          hasDiningArea: true,
          hasStairsUp: false,
          hasStairsDown: false,
          bathrooms: Math.ceil(totalBhk / 2) + 1
        };
      }
      
      if (floorIndex === 0) {
        return {
          bedrooms: bedroomsForThisFloor,
          hasKitchen: true,
          hasLivingRoom: true,
          hasDiningArea: true,
          hasStairsUp: true,
          hasStairsDown: false,
          bathrooms: bedroomsForThisFloor > 0 ? 2 : 1
        };
      }
      
      return {
        bedrooms: bedroomsForThisFloor,
        hasKitchen: false,
        hasLivingRoom: floorIndex === 1,
        hasDiningArea: false,
        hasStairsUp: floorIndex < totalFloors - 1,
        hasStairsDown: true,
        bathrooms: Math.max(1, Math.ceil(bedroomsForThisFloor / 2))
      };
    };

    const generateFloorPrompt = (floorIndex: number, totalFloors: number) => {
      const floorName = floorNames[floorIndex];
      const distribution = getRoomDistribution(bhk, totalFloors, floorIndex);
      
      const plotWidth = width || Math.round(Math.sqrt(sqft * 1.2));
      const plotLength = length || Math.round(sqft / plotWidth);
      
      // Calculate realistic room dimensions based on plot size
      const masterW = Math.round(plotWidth * 0.35);
      const masterL = Math.round(plotLength * 0.35);
      const livingW = Math.round(plotWidth * 0.3);
      const livingL = Math.round(plotLength * 0.28);
      const bedroomW = Math.round(plotWidth * 0.25);
      const bedroomL = Math.round(plotLength * 0.25);
      const kitchenW = Math.round(plotWidth * 0.28);
      const kitchenL = Math.round(plotLength * 0.25);
      const diningW = Math.round(plotWidth * 0.25);
      const diningL = Math.round(plotLength * 0.28);
      const bathW = 10;
      const bathL = 5;
      const balconyW = 14;
      const balconyL = 8;
      
      // Build room list with exact dimensions
      let roomsWithDimensions = [];
      let bedroomCounter = 1;
      
      // Master bedroom first
      if (distribution.bedrooms > 0) {
        roomsWithDimensions.push(`MASTER BEDROOM ${bedroomCounter} (${masterW}x${masterL})`);
        bedroomCounter++;
      }
      
      // Living room
      if (distribution.hasLivingRoom) {
        roomsWithDimensions.push(`LIVING BEDROOM ${bedroomCounter} (${livingW}x${livingL})`);
        bedroomCounter++;
      }
      
      // Additional bedrooms
      for (let b = 1; b < distribution.bedrooms; b++) {
        roomsWithDimensions.push(`BEDROOM ${bedroomCounter} (${bedroomW}x${bedroomL})`);
        bedroomCounter++;
      }
      
      // Kitchen and dining
      if (distribution.hasKitchen) {
        roomsWithDimensions.push(`KITCHEN (${kitchenW}x${kitchenL})`);
        roomsWithDimensions.push(`DINING (${diningW}x${diningL})`);
      }
      
      // Bathrooms
      for (let bath = 0; bath < distribution.bathrooms; bath++) {
        roomsWithDimensions.push(`BATHROOM (${bathW}x${bathL})`);
      }
      
      // Balconies
      const balconyCount = Math.min(4, distribution.bedrooms + 1);
      for (let bal = 0; bal < balconyCount; bal++) {
        roomsWithDimensions.push(`BALCONI${bal === 0 ? 'E' : 'ES'} (${balconyW}x${balconyL})`);
      }

      const roomsList = roomsWithDimensions.join(', ');

      return `Professional 2D architectural floor plan, black and white technical drawing style, top-down view of ${bhk} BHK house ${floorName}, clean white background with black line work, thick black walls forming room boundaries, each room clearly labeled with room name and dimensions in parentheses format like "MASTER BEDROOM 1 (26x25)", rooms: ${roomsList}, furniture outlines inside rooms (beds rectangles, sofa shapes, dining table, kitchen counter), door openings with quarter-circle swing arcs, window symbols on exterior walls, compass rose in bottom right corner showing N S E W directions, title block at bottom center reading "${floors === 1 ? 'SINGLE' : floorName.toUpperCase()} FLOOR PLAN" with "TOTAL AREA: ${sqft} SQ FT" and "SCALE: 1/8" = 1'-0", dashed line border around entire plan, small circles with plus symbols at exterior corners, ${facing.toUpperCase()} facing entrance${distribution.hasStairsUp ? ', staircase marked with UP arrow' : ''}${distribution.hasStairsDown ? ', staircase marked with DN arrow' : ''}, professional architectural blueprint style, ultra detailed, high resolution, crisp clean lines`;
    };

    console.log(`Generating ${floors} floor plans with Freepik AI...`);

    const floorPlanImages: string[] = [];
    
    for (let i = 0; i < floors; i++) {
      const floorPrompt = generateFloorPrompt(i, floors);
      console.log(`Generating ${floorNames[i]} plan...`);
      console.log(`Prompt: ${floorPrompt.substring(0, 300)}...`);

      const response = await fetch("https://api.freepik.com/v1/ai/text-to-image", {
        method: "POST",
        headers: {
          "x-freepik-api-key": apiKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          prompt: floorPrompt,
          negative_prompt: "3D render, 3D rendering, photorealistic, colored, colorful, digital art, computer generated, CGI, exterior view, building facade, house front, outside view, street view, cars, landscaping, trees, perspective view, isometric, blurry, low quality, distorted, multiple floors in one image, realistic photo, watercolor, oil painting, cartoon, anime, vibrant colors, neon, gradient backgrounds, shadows, shading, grayscale gradient, gray walls, dark background",
          styling: {
            style: "photo"
          },
          image: {
            size: "square_1_1"
          }
        })
      });

      const data = await response.json();

      if (!response.ok) {
        console.error(`Freepik error for ${floorNames[i]}:`, data);
        
        if (response.status === 429) {
          return new Response(
            JSON.stringify({ 
              error: "Freepik AI service at capacity. Try again in a few minutes.", 
              success: false 
            }),
            { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        
        return new Response(
          JSON.stringify({ 
            error: data.message || `Failed to generate ${floorNames[i]} plan with Freepik.`, 
            success: false 
          }),
          { status: response.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (!data.data?.[0]?.base64) {
        console.error(`No image from Freepik for ${floorNames[i]}:`, data);
        return new Response(
          JSON.stringify({ 
            error: `Invalid response from Freepik for ${floorNames[i]}`, 
            success: false 
          }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const imageUrl = `data:image/png;base64,${data.data[0].base64}`;
      floorPlanImages.push(imageUrl);
      console.log(`${floorNames[i]} generated successfully`);
      
      // Add delay between requests to avoid rate limiting
      if (i < floors - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    console.log(`All ${floors} floor plans generated successfully with Freepik`);

    const { error: updateError } = await supabaseClient
      .from("architect_plans")
      .update({
        ai_generated_file: JSON.stringify({
          floorPlans: floorPlanImages,
          floors: floors,
          floorNames: floorNames.slice(0, floors)
        }),
        payment_status: "completed"
      })
      .eq("id", planId);

    if (updateError) {
      console.error("Database update error:", updateError);
      throw updateError;
    }

    console.log("Plan updated successfully with all floor images");

    return new Response(
      JSON.stringify({ 
        success: true,
        floorPlans: floorPlanImages,
        floors: floors
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error: any) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ 
        error: error.message || "An unexpected error occurred", 
        success: false 
      }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
