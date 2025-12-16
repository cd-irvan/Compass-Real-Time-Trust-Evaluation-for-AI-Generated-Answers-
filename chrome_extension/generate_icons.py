#!/usr/bin/env python3
"""
Generate simple icons for the Chrome extension
"""

from PIL import Image, ImageDraw, ImageFont
import os

def create_icon(size):
    """Create a simple icon with a magnifying glass and colorful gradient"""
    # Create image with transparent background
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    
    # Draw gradient background circle
    colors = [
        (102, 126, 234),  # Purple-blue
        (118, 75, 162)    # Purple
    ]
    
    # Draw filled circle
    margin = size // 8
    draw.ellipse([margin, margin, size-margin, size-margin], 
                 fill=(102, 126, 234, 255))
    
    # Draw magnifying glass
    center_x, center_y = size // 2, size // 2 - size // 10
    glass_radius = size // 4
    
    # Glass circle (white)
    draw.ellipse([center_x - glass_radius, center_y - glass_radius,
                  center_x + glass_radius, center_y + glass_radius],
                 fill=(255, 255, 255, 200))
    
    # Glass rim (darker)
    rim_width = max(2, size // 32)
    for i in range(rim_width):
        draw.ellipse([center_x - glass_radius + i, center_y - glass_radius + i,
                      center_x + glass_radius - i, center_y + glass_radius - i],
                     outline=(255, 255, 255, 255))
    
    # Handle
    handle_start_x = center_x + int(glass_radius * 0.7)
    handle_start_y = center_y + int(glass_radius * 0.7)
    handle_end_x = center_x + int(glass_radius * 1.4)
    handle_end_y = center_y + int(glass_radius * 1.4)
    handle_width = max(3, size // 16)
    
    draw.line([handle_start_x, handle_start_y, handle_end_x, handle_end_y],
              fill=(255, 255, 255, 255), width=handle_width)
    
    return img

def main():
    """Generate all required icon sizes"""
    sizes = [16, 48, 128]
    
    print("Generating extension icons...")
    
    icons_dir = os.path.dirname(os.path.abspath(__file__)) + '/icons'
    os.makedirs(icons_dir, exist_ok=True)
    
    for size in sizes:
        icon = create_icon(size)
        filename = f'{icons_dir}/icon{size}.png'
        icon.save(filename, 'PNG')
        print(f"  ✓ Created {filename}")
    
    print("\n✅ All icons generated successfully!")
    print(f"   Location: {icons_dir}")

if __name__ == '__main__':
    try:
        main()
    except ImportError:
        print("PIL/Pillow not installed. Installing...")
        import subprocess
        subprocess.run(['pip3', 'install', '--break-system-packages', 'pillow'])
        print("\nPlease run the script again:")
        print("python3 generate_icons.py")

